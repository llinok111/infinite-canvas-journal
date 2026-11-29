/* ============================================================
   InfiniteCanvas —— 极简无限画布引擎
   · 视口变换 translate(tx,ty) scale(k)
   · 滚轮平移 / ⌘+滚轮缩放 / 双指捏合
   · 节点自由拖动，位置回调给上层保存
   · 小地图绘制与跳转
   不依赖任何库。
   ============================================================ */
(function (global) {
  "use strict";

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);

  class InfiniteCanvas {
    constructor(opts) {
      this.viewport = opts.viewport;
      this.world = opts.world;
      this.onTransform = opts.onTransform || function () {};
      this.onNodeClick = opts.onNodeClick || function () {};
      this.onShotClick = opts.onShotClick || function () {};
      this.onNodeMove = opts.onNodeMove || function () {};
      this.onNodeDrag = opts.onNodeDrag || function () {};
      this.minScale = opts.minScale || 0.2;
      this.maxScale = opts.maxScale || 2.6;

      this.tx = 0;
      this.ty = 0;
      this.k = 1;

      this.nodes = new Map(); // id -> { el, x, y, w, h, kind }
      this.minimap = null;

      this._pointers = new Map();
      this._mode = null;
      this._drag = null;
      this._pan = null;
      this._pinch = null;
      this._raf = 0;
      this._mapRaf = 0;
      this.suppressClick = false;

      this._bind();
      this._apply();
    }

    /* ---------- 坐标 ---------- */
    screenToWorld(clientX, clientY) {
      const r = this.viewport.getBoundingClientRect();
      return {
        x: (clientX - r.left - this.tx) / this.k,
        y: (clientY - r.top - this.ty) / this.k
      };
    }

    worldToScreen(x, y) {
      const r = this.viewport.getBoundingClientRect();
      return { x: x * this.k + this.tx + r.left, y: y * this.k + this.ty + r.top };
    }

    /* ---------- 变换 ---------- */
    _apply() {
      this.world.style.transform =
        "translate3d(" + this.tx + "px," + this.ty + "px,0) scale(" + this.k + ")";
      this._updateBackground();
      this.onTransform(this.tx, this.ty, this.k);
      this._scheduleMinimap();
    }

    _updateBackground() {
      let grid = 26 * this.k;
      while (grid < 16) grid *= 2;
      const vp = this.viewport;
      vp.style.backgroundSize = grid + "px " + grid + "px";
      vp.style.backgroundPosition =
        (this.tx % grid) + "px " + (this.ty % grid) + "px";
    }

    setTransform(tx, ty, k, animate) {
      const nk = clamp(k, this.minScale, this.maxScale);
      if (animate) {
        this.animateTo(tx, ty, nk);
      } else {
        this._stopAnim();
        this.tx = tx;
        this.ty = ty;
        this.k = nk;
        this._apply();
      }
    }

    zoomAt(factor, clientX, clientY, animate) {
      const r = this.viewport.getBoundingClientRect();
      const px = clientX == null ? r.width / 2 : clientX - r.left;
      const py = clientY == null ? r.height / 2 : clientY - r.top;
      const nk = clamp(this.k * factor, this.minScale, this.maxScale);
      if (Math.abs(nk - this.k) < 1e-5) return;
      const wx = (px - this.tx) / this.k;
      const wy = (py - this.ty) / this.k;
      const tx = px - wx * nk;
      const ty = py - wy * nk;
      if (animate) this.animateTo(tx, ty, nk);
      else {
        this._stopAnim();
        this.k = nk;
        this.tx = tx;
        this.ty = ty;
        this._apply();
      }
    }

    zoomTo(k, clientX, clientY, animate) {
      this.zoomAt(clamp(k, this.minScale, this.maxScale) / this.k, clientX, clientY, animate);
    }

    _stopAnim() {
      if (this._raf) cancelAnimationFrame(this._raf);
      this._raf = 0;
    }

    animateTo(tx, ty, k, dur) {
      this._stopAnim();
      const t0 = performance.now();
      const f = { tx: this.tx, ty: this.ty, k: this.k };
      const d = dur || 440;
      const step = (now) => {
        const p = Math.min(1, (now - t0) / d);
        const e = easeOut(p);
        this.tx = f.tx + (tx - f.tx) * e;
        this.ty = f.ty + (ty - f.ty) * e;
        this.k = f.k + (k - f.k) * e;
        this._apply();
        if (p < 1) this._raf = requestAnimationFrame(step);
        else this._raf = 0;
      };
      this._raf = requestAnimationFrame(step);
    }

    /** 把世界坐标点放到视口中心 */
    focus(x, y, k, animate) {
      const vw = this.viewport.clientWidth;
      const vh = this.viewport.clientHeight;
      const nk = k == null ? this.k : clamp(k, this.minScale, this.maxScale);
      const tx = vw / 2 - x * nk;
      const ty = vh / 2 - y * nk;
      if (animate === false) this.setTransform(tx, ty, nk);
      else this.animateTo(tx, ty, nk);
    }

    /** 适配到给定世界范围 */
    fit(bounds, pad, animate) {
      const b = bounds || this.getBounds();
      if (!b) return;
      const p = pad == null ? 90 : pad;
      const vw = this.viewport.clientWidth;
      const vh = this.viewport.clientHeight;
      const w = Math.max(b.maxX - b.minX, 1);
      const h = Math.max(b.maxY - b.minY, 1);
      const nk = clamp(
        Math.min((vw - p * 2) / w, (vh - p * 2) / h),
        this.minScale,
        this.maxScale
      );
      const tx = (vw - w * nk) / 2 - b.minX * nk;
      const ty = (vh - h * nk) / 2 - b.minY * nk;
      if (animate === false) this.setTransform(tx, ty, nk);
      else this.animateTo(tx, ty, nk);
    }

    /** 节点集合的世界包围盒 */
    getBounds(includeView) {
      if (!this.nodes.size) return null;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      this.nodes.forEach((n) => {
        minX = Math.min(minX, n.x);
        minY = Math.min(minY, n.y);
        maxX = Math.max(maxX, n.x + n.w);
        maxY = Math.max(maxY, n.y + n.h);
      });
      if (includeView) {
        const v = this.getViewBounds();
        minX = Math.min(minX, v.minX);
        minY = Math.min(minY, v.minY);
        maxX = Math.max(maxX, v.maxX);
        maxY = Math.max(maxY, v.maxY);
      }
      return { minX, minY, maxX, maxY };
    }

    getViewBounds() {
      const vw = this.viewport.clientWidth;
      const vh = this.viewport.clientHeight;
      return {
        minX: -this.tx / this.k,
        minY: -this.ty / this.k,
        maxX: (vw - this.tx) / this.k,
        maxY: (vh - this.ty) / this.k
      };
    }

    /* ---------- 节点 ---------- */
    registerNode(id, el, x, y, kind) {
      const old = this.nodes.get(id);
      if (old && old.el !== el) {
        // 同一 id 重新渲染，沿用位置
        x = old.x;
        y = old.y;
      }
      this.nodes.set(id, { el, x, y, w: el.offsetWidth || 300, h: el.offsetHeight || 200, kind: kind || "" });
      el.style.transform = "translate3d(" + x + "px," + y + "px,0)";
      return this.nodes.get(id);
    }

    measureNode(id) {
      const n = this.nodes.get(id);
      if (!n) return;
      n.w = n.el.offsetWidth || n.w;
      n.h = n.el.offsetHeight || n.h;
    }

    setNodePos(id, x, y, el) {
      const n = this.nodes.get(id);
      if (!n) return;
      n.x = x;
      n.y = y;
      (el || n.el).style.transform = "translate3d(" + x + "px," + y + "px,0)";
      this._scheduleMinimap();
    }

    getNodePos(id) {
      const n = this.nodes.get(id);
      return n ? { x: n.x, y: n.y } : null;
    }

    /* ---------- 指针交互 ---------- */
    _bind() {
      const vp = this.viewport;

      vp.addEventListener("pointerdown", (e) => this._onDown(e));
      vp.addEventListener("pointermove", (e) => this._onMove(e));
      vp.addEventListener("pointerup", (e) => this._onUp(e));
      vp.addEventListener("pointercancel", (e) => this._onUp(e, true));

      vp.addEventListener(
        "wheel",
        (e) => {
          e.preventDefault();
          this._stopAnim();
          const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
          const dy = e.deltaY * unit;
          const dx = e.deltaX * unit;

          if (e.ctrlKey || e.metaKey) {
            const factor = Math.exp(-dy * 0.0022);
            this.zoomAt(factor, e.clientX, e.clientY, false);
          } else {
            this.tx -= dx;
            this.ty -= dy;
            this._apply();
          }
        },
        { passive: false }
      );

      // 拖动结束后压掉一次误触点击
      vp.addEventListener(
        "click",
        (e) => {
          if (this.suppressClick) {
            e.preventDefault();
            e.stopPropagation();
            this.suppressClick = false;
          }
        },
        true
      );

      window.addEventListener("resize", () => this._apply());
    }

    _onDown(e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this._pointers.size === 2) {
        this._endPointerAction(false);
        this._beginPinch();
        return;
      }
      if (this._pointers.size > 2) return;

      this._stopAnim();

      if (e.target.closest("a")) return;

      const nodeEl = e.target.closest(".node");
      const wrap = nodeEl && nodeEl.closest(".node-wrap");
      if (wrap) {
        const id = wrap.dataset.id;
        const p = this.nodes.get(id);
        if (p) {
          this._mode = "node";
          this._drag = {
            id: id,
            el: wrap,
            sx: e.clientX,
            sy: e.clientY,
            ox: p.x,
            oy: p.y,
            moved: false,
            shot: e.target.closest(".shot")
          };
          wrap.classList.add("is-dragging");
          this._capture(e.pointerId);
          return;
        }
      }

      this._mode = "pan";
      this._pan = {
        sx: e.clientX,
        sy: e.clientY,
        tx: this.tx,
        ty: this.ty,
        moved: false
      };
      this.viewport.classList.add("is-panning");
      this._capture(e.pointerId);
    }

    _capture(pointerId) {
      try {
        this.viewport.setPointerCapture(pointerId);
      } catch (err) {
        /* 忽略 */
      }
    }

    _onMove(e) {
      if (this._pointers.has(e.pointerId)) {
        this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      if (this._pinch) {
        this._updatePinch();
        return;
      }

      if (this._mode === "node" && this._drag) {
        const d = this._drag;
        const dx = e.clientX - d.sx;
        const dy = e.clientY - d.sy;
        if (!d.moved && Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
        if (!d.moved) return;
        this.setNodePos(d.id, d.ox + dx / this.k, d.oy + dy / this.k, d.el);
        this.onNodeDrag(d.id);
        return;
      }

      if (this._mode === "pan" && this._pan) {
        const p = this._pan;
        const dx = e.clientX - p.sx;
        const dy = e.clientY - p.sy;
        if (!p.moved && Math.abs(dx) + Math.abs(dy) > 3) p.moved = true;
        this.tx = p.tx + dx;
        this.ty = p.ty + dy;
        this._apply();
      }
    }

    _onUp(e, cancelled) {
      this._pointers.delete(e.pointerId);

      if (this._pinch) {
        if (this._pointers.size < 2) {
          this._pinch = null;
          this._mode = null;
        }
        return;
      }

      if (this._mode === "node" && this._drag) {
        const d = this._drag;
        d.el.classList.remove("is-dragging");
        this._drag = null;
        this._mode = null;
        if (d.moved) {
          this.suppressClick = true;
          const pos = this.getNodePos(d.id);
          this.measureNode(d.id);
          if (pos) this.onNodeMove(d.id, pos.x, pos.y);
        } else if (!cancelled) {
          // 指针捕获会让 click 的 target 变成 viewport，
          // 所以点击一律在这里分发，不依赖 click 事件。
          if (d.shot) this.onShotClick(d.id, d.shot);
          else this.onNodeClick(d.id);
        }
        return;
      }

      if (this._mode === "pan") {
        this.viewport.classList.remove("is-panning");
        this._pan = null;
        this._mode = null;
      }
    }

    _endPointerAction(apply) {
      if (this._drag) {
        this._drag.el.classList.remove("is-dragging");
        this._drag = null;
      }
      this.viewport.classList.remove("is-panning");
      this._drag = null;
      this._pan = null;
      this._mode = null;
      if (apply === false) this._pointers.clear();
    }

    _beginPinch() {
      const pts = Array.from(this._pointers.values());
      if (pts.length < 2) return;
      const dx = pts[0].x - pts[1].x;
      const dy = pts[0].y - pts[1].y;
      this._stopAnim();
      this._pinch = {
        dist: Math.max(Math.hypot(dx, dy), 1),
        mid: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 },
        k: this.k,
        tx: this.tx,
        ty: this.ty
      };
      this._mode = "pinch";
    }

    _updatePinch() {
      const pts = Array.from(this._pointers.values());
      if (pts.length < 2 || !this._pinch) return;
      const p = this._pinch;
      const dx = pts[0].x - pts[1].x;
      const dy = pts[0].y - pts[1].y;
      const dist = Math.max(Math.hypot(dx, dy), 1);
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      const r = this.viewport.getBoundingClientRect();
      const nk = clamp(p.k * (dist / p.dist), this.minScale, this.maxScale);
      const wx = (p.mid.x - r.left - p.tx) / p.k;
      const wy = (p.mid.y - r.top - p.ty) / p.k;
      this.k = nk;
      this.tx = mid.x - r.left - wx * nk;
      this.ty = mid.y - r.top - wy * nk;
      this._apply();
    }

    /* ---------- 小地图 ---------- */
    attachMinimap(canvas, container) {
      this.minimap = { canvas: canvas, box: container, ctx: canvas.getContext("2d") };
      const jump = (e) => {
        const b = this.getBounds(true);
        if (!b) return;
        const geo = this._minimapGeo(b);
        const rect = canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const wx = (x - geo.ox) / geo.s;
        const wy = (y - geo.oy) / geo.s;
        this.focus(wx, wy, this.k);
      };
      canvas.addEventListener("pointerdown", jump);
      this._scheduleMinimap();
    }

    _minimapGeo(b) {
      const canvas = this.minimap.canvas;
      const w = canvas.clientWidth || 174;
      const h = canvas.clientHeight || 112;
      const pad = 26;
      const bw = Math.max(b.maxX - b.minX, 1);
      const bh = Math.max(b.maxY - b.minY, 1);
      const s = Math.min((w - pad) / bw, (h - pad) / bh);
      const ox = (w - bw * s) / 2 - b.minX * s;
      const oy = (h - bh * s) / 2 - b.minY * s;
      return { s: s, ox: ox, oy: oy, w: w, h: h };
    }

    _scheduleMinimap() {
      if (!this.minimap || this._mapRaf) return;
      this._mapRaf = requestAnimationFrame(() => {
        this._mapRaf = 0;
        this.drawMinimap();
      });
    }

    drawMinimap() {
      const m = this.minimap;
      if (!m) return;
      const canvas = m.canvas;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(rect.width * dpr)) {
        canvas.width = Math.round(rect.width * dpr);
        canvas.height = Math.round(rect.height * dpr);
      }
      const ctx = m.ctx;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);

      const b = this.getBounds(true);
      if (!b) return;
      const geo = this._minimapGeo(b);
      const css = getComputedStyle(document.documentElement);
      const dotColor = css.getPropertyValue("--dot").trim() || "#2a2f36";

      ctx.fillStyle = dotColor;
      ctx.globalAlpha = 0.25;
      for (let x = 0; x < rect.width; x += 12) {
        for (let y = 0; y < rect.height; y += 12) {
          ctx.fillRect(x, y, 1, 1);
        }
      }
      ctx.globalAlpha = 1;

      this.nodes.forEach((n) => {
        const x = n.x * geo.s + geo.ox;
        const y = n.y * geo.s + geo.oy;
        const w = Math.max(n.w * geo.s, 1.5);
        const h = Math.max(n.h * geo.s, 1.5);
        ctx.fillStyle = n.kind || "#8a857c";
        ctx.globalAlpha = 0.55;
        ctx.fillRect(x, y, w, h);
        ctx.globalAlpha = 1;
      });

      const v = this.getViewBounds();
      const vx = v.minX * geo.s + geo.ox;
      const vy = v.minY * geo.s + geo.oy;
      const vw = (v.maxX - v.minX) * geo.s;
      const vh = (v.maxY - v.minY) * geo.s;

      ctx.strokeStyle = css.getPropertyValue("--accent").trim() || "#dd8355";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(vx + 0.5, vy + 0.5, vw - 1, vh - 1);
      ctx.fillStyle = css.getPropertyValue("--accent").trim() || "#dd8355";
      ctx.globalAlpha = 0.06;
      ctx.fillRect(vx, vy, vw, vh);
      ctx.globalAlpha = 1;
    }
  }

  global.InfiniteCanvas = InfiniteCanvas;
})(window);
