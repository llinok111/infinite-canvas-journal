/* ============================================================
   main.js —— 渲染、布局、搜索筛选、面板、灯箱
   依赖：data.js（SITE / ENTRIES / RELEASES / POSITIONS）
        canvas.js（InfiniteCanvas）
   ============================================================ */
(function () {
  "use strict";

  /* ---------- 配置 ---------- */
  const LS_LAYOUT = "icj:layout:v1";
  const LS_VIEW = "icj:view:v1";
  const LS_THEME = "icj:theme";
  const LS_LINKS = "icj:links:v1";

  const KINDS = SITE.kinds || {};
  const KIND_ORDER = SITE.kindOrder || Object.keys(KINDS);
  const STATUSES = SITE.statuses || {};
  const WEEK = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  const nodesEl = $("#nodes");
  const linksEl = $("#links");
  const viewport = $("#viewport");
  const world = $("#world");

  /* ---------- 工具 ---------- */
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function inlineMd(s) {
    return esc(s)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  }

  function mdLite(text) {
    if (!text) return "";
    const lines = String(text).split(/\r?\n/);
    let html = "";
    let inList = false;
    const closeList = () => {
      if (inList) {
        html += "</ul>";
        inList = false;
      }
    };
    lines.forEach((raw) => {
      const line = raw.trim();
      if (!line) return closeList();
      const li = line.match(/^(?:[-*]|\d+\.)\s+(.*)$/);
      if (li) {
        if (!inList) {
          html += "<ul>";
          inList = true;
        }
        html += "<li>" + inlineMd(li[1]) + "</li>";
        return;
      }
      closeList();
      html += "<p>" + inlineMd(line) + "</p>";
    });
    closeList();
    return html;
  }

  function parseDate(s) {
    const p = String(s || "").split("-").map(Number);
    return new Date(p[0] || 1970, (p[1] || 1) - 1, p[2] || 1);
  }

  function monthTag(d) {
    return ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"][d.getMonth()];
  }

  function fmtDay(d) {
    return String(d.getDate()).padStart(2, "0");
  }

  function fmtMD(s) {
    const d = parseDate(s);
    return (d.getMonth() + 1) + "." + fmtDay(d);
  }

  function kindOf(k) {
    return KINDS[k] || { label: k || "记录", color: "#8a857c", desc: "" };
  }

  function plain(text) {
    return String(text || "")
      .replace(/[*`#>]/g, "")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/\s+/g, " ")
      .trim();
  }

  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.add("is-on");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove("is-on"), 2400);
  }

  function copyText(text) {
    const done = () => toast("布局已复制，可粘回 data.js 的 POSITIONS");
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, () => fallback());
    } else fallback();

    function fallback() {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.cssText = "position:fixed;left:-9999px;top:0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
        done();
      } catch (e) {
        toast("复制失败，请手动从控制台取");
        console.log(text);
      }
      ta.remove();
    }
  }

  /* ---------- 数据整理 ---------- */
  const entries = (ENTRIES || []).slice().sort((a, b) => {
    const da = (a.date || "") + " " + (a.time || "00:00");
    const db = (b.date || "") + " " + (b.time || "00:00");
    return da < db ? -1 : da > db ? 1 : 0;
  });
  const byId = new Map(entries.map((e) => [e.id, e]));
  const allTags = Array.from(
    entries.reduce((set, e) => {
      (e.tags || []).forEach((t) => set.add(t));
      return set;
    }, new Set())
  );

  /* ---------- 画布初始化 ---------- */
  let layoutStore = {};
  try {
    layoutStore = JSON.parse(localStorage.getItem(LS_LAYOUT) || "{}") || {};
  } catch (e) {
    layoutStore = {};
  }

  let viewSaved = null;
  try {
    viewSaved = JSON.parse(localStorage.getItem(LS_VIEW) || "null");
  } catch (e) {
    viewSaved = null;
  }

  let saveViewTimer = 0;
  let canvas = null;

  /* ---------- 连线状态 ---------- */
  const NS = "http://www.w3.org/2000/svg";
  let linkOps = { added: [], removed: [] };
  if (typeof LINKS !== "undefined" && LINKS) {
    linkOps.added = (LINKS.added || []).slice();
    linkOps.removed = (LINKS.removed || []).slice();
  }
  try {
    const savedLinks = JSON.parse(localStorage.getItem(LS_LINKS) || "null");
    if (savedLinks && Array.isArray(savedLinks.added)) linkOps.added = savedLinks.added;
    if (savedLinks && Array.isArray(savedLinks.removed)) linkOps.removed = savedLinks.removed;
  } catch (e) {
    /* 忽略损坏的本地数据 */
  }
  let linkList = [];
  let selectedLink = null;
  let dragLink = null;
  let tempPath = null;
  let linkDragRaf = 0;

  function saveLinks() {
    try {
      localStorage.setItem(LS_LINKS, JSON.stringify(linkOps));
    } catch (e) {
      /* 忽略 */
    }
  }

  function saveView() {
    if (!canvas) return;
    clearTimeout(saveViewTimer);
    saveViewTimer = setTimeout(() => {
      if (!canvas) return;
      try {
        localStorage.setItem(
          LS_VIEW,
          JSON.stringify({ tx: Math.round(canvas.tx), ty: Math.round(canvas.ty), k: +canvas.k.toFixed(3) })
        );
      } catch (e) {
        /* 隐私模式下忽略 */
      }
    }, 400);
  }

  function saveLayout(id, x, y) {
    layoutStore[id] = { x: Math.round(x), y: Math.round(y) };
    try {
      localStorage.setItem(LS_LAYOUT, JSON.stringify(layoutStore));
    } catch (e) {
      /* 忽略 */
    }
    drawLinks();
    canvas.drawMinimap();
  }

  canvas = new InfiniteCanvas({
    viewport: viewport,
    world: world,
    onNodeClick: (id) => openDetail(id),
    onShotClick: (id, shotEl) => {
      const e = byId.get(id);
      if (e) openLightbox(e.images || [], Number((shotEl && shotEl.dataset.shot) || 0));
    },
    onNodeMove: (id, x, y) => saveLayout(id, x, y),
    onNodeDrag: () => {
      if (linkDragRaf) return;
      linkDragRaf = requestAnimationFrame(() => {
        linkDragRaf = 0;
        refreshLinkPaths();
      });
    },
    onTransform: (tx, ty, k) => {
      $("#zoomValue").textContent = Math.round(k * 100) + "%";
      saveView();
      updateToolbar();
    }
  });
  canvas.attachMinimap($("#minimapCanvas"), $("#minimap"));

  function posOf(e) {
    if (layoutStore[e.id]) return layoutStore[e.id];
    if (typeof POSITIONS !== "undefined" && POSITIONS[e.id]) return POSITIONS[e.id];
    if (e.pos) return e.pos;
    return null;
  }

  /* ---------- 渲染卡片 ---------- */
  function cardHTML(e) {
    const k = kindOf(e.kind);
    const imgs = e.images || [];
    const shown = imgs.slice(0, 4);
    const extra = imgs.length - shown.length;

    let gallery = "";
    if (shown.length) {
      const count = imgs.length > 4 ? "more" : String(imgs.length);
      gallery =
        '<div class="node-gallery" data-count="' + count + '">' +
        shown
          .map((img, i) => {
            const more = extra > 0 && i === shown.length - 1;
            return (
              '<button class="shot" type="button" data-shot="' + i + '" aria-label="查看图片">' +
              '<img src="' + esc(img.src) + '" alt="' + esc(img.caption || e.title) + '" loading="lazy" decoding="async">' +
              (more ? '<span class="shot-more">+' + (extra + 1) + "</span>" : "") +
              "</button>"
            );
          })
          .join("") +
        "</div>";
    }

    const tags = (e.tags || []).length
      ? '<div class="node-tags">' + e.tags.map((t) => '<span class="t">' + esc(t) + "</span>").join("") + "</div>"
      : "";

    const status = e.status && STATUSES[e.status]
      ? '<span class="node-status" data-s="' + esc(e.status) + '"><i></i>' + esc(STATUSES[e.status]) + "</span>"
      : "";

    const progress =
      typeof e.progress === "number"
        ? '<div class="node-progress"><span style="width:' + Math.max(0, Math.min(100, e.progress)) + '%"></span></div>'
        : "";

    const hasBody = !!e.body;
    const summary = e.summary || plain(e.body).slice(0, 96) || "";

    return (
      '<article class="node" style="--kind:' + esc(k.color) + '">' +
      '<div class="node-top">' +
      '<span class="node-kind"><span class="dot"></span>' + esc(k.label) + "</span>" +
      (e.time ? '<span class="node-time">' + esc(e.time) + "</span>" : "") +
      "</div>" +
      '<h2 class="node-title">' + esc(e.title) + "</h2>" +
      (summary ? '<p class="node-summary">' + esc(summary) + "</p>" : "") +
      gallery +
      tags +
      (status || hasBody
        ? '<div class="node-foot">' +
          status +
          (hasBody
            ? '<span class="node-more">全文<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6"/></svg></span>'
            : "") +
          "</div>"
        : "") +
      progress +
      "</article>"
    );
  }

  function render() {
    nodesEl.innerHTML = "";
    entries.forEach((e, i) => {
      const wrap = document.createElement("div");
      wrap.className = "node-wrap";
      wrap.dataset.id = e.id;
      wrap.style.zIndex = String(i + 1);
      wrap.innerHTML = cardHTML(e);
      const card = wrap.firstElementChild;
      card.style.setProperty("--delay", Math.min(i * 22, 420) + "ms");
      // 动画结束后彻底交还控制权，否则 opacity 会压住搜索的变暗效果
      card.addEventListener(
        "animationend",
        () => {
          card.style.animation = "none";
        },
        { once: true }
      );

      // 卡片内缩略图 → 灯箱
      $$("[data-shot]", wrap).forEach((btn) => {
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          openLightbox(e.images || [], Number(btn.dataset.shot));
        });
      });

      // 右侧连接手柄：拖到另一张卡片上建立连线
      const linkBtn = document.createElement("button");
      linkBtn.type = "button";
      linkBtn.className = "node-link-handle";
      linkBtn.title = "拖到另一张卡片上连线";
      linkBtn.setAttribute("aria-label", "从这张卡片拉一条连线");
      linkBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16M14 6l6 6-6 6"/></svg>';
      linkBtn.addEventListener("pointerdown", (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
        startNewLink(e.id);
      });
      wrap.appendChild(linkBtn);

      nodesEl.appendChild(wrap);
    });

    entries.forEach((e) => {
      const el = nodesEl.querySelector('.node-wrap[data-id="' + cssEsc(e.id) + '"]');
      if (el) canvas.registerNode(e.id, el, 0, 0, kindOf(e.kind).color);
    });
  }

  function cssEsc(s) {
    return String(s).replace(/["\\]/g, "\\$&");
  }

  /* ---------- 自动布局：日期列 + 列内交错 ---------- */
  let dateMarks = [];

  function layoutAll(fit) {
    const groups = new Map();
    entries.forEach((e) => {
      if (!groups.has(e.date)) groups.set(e.date, []);
      groups.get(e.date).push(e);
    });
    const dates = Array.from(groups.keys()).sort();
    const firstId = entries.length ? entries[0].id : null;
    const cardW = firstId && canvas.nodes.get(firstId) ? canvas.nodes.get(firstId).w : 300;
    const colGap = cardW + 92;
    const step = 34;

    let x = 0;
    dateMarks = [];

    dates.forEach((date) => {
      const list = groups.get(date);
      let y = 0;
      list.forEach((e, i) => {
        const node = canvas.nodes.get(e.id);
        if (!node) return;
        const saved = posOf(e);
        if (saved && typeof saved.x === "number") {
          canvas.setNodePos(e.id, saved.x, saved.y);
        } else {
          canvas.setNodePos(e.id, x + (i % 2 ? 36 : 0), y);
        }
        y += node.h + step;
      });
      dateMarks.push({ date: date, x: x, y: -150, count: list.length });
      x += colGap;
    });

    renderDateMarks();
    drawLinks();
    canvas.drawMinimap();

    if (fit) {
      const b = contentBounds();
      if (b) canvas.fit(b, 70, false);
    }
  }

  function contentBounds() {
    const b = canvas.getBounds();
    if (!b) return null;
    return {
      minX: b.minX - 30,
      minY: Math.min(b.minY, -170),
      maxX: Math.max(b.maxX, ...dateMarks.map((d) => d.x + 300)) + 30,
      maxY: b.maxY + 40
    };
  }

  function renderDateMarks() {
    $$(".date-mark", nodesEl).forEach((n) => n.remove());
    const frag = document.createDocumentFragment();
    dateMarks.forEach((m) => {
      const d = parseDate(m.date);
      const el = document.createElement("div");
      el.className = "date-mark";
      el.style.transform = "translate3d(" + m.x + "px," + m.y + "px,0)";
      el.innerHTML =
        '<div class="dm-top"><span class="dm-day">' + fmtDay(d) + "</span>" +
        '<span class="dm-month">' + monthTag(d) + "</span></div>" +
        '<div class="dm-week">' + WEEK[d.getDay()] + " · " + m.count + " 条</div>";
      frag.appendChild(el);
    });
    nodesEl.insertBefore(frag, nodesEl.firstChild);
  }

  /* ---------- 关系连线 ---------- */
  // 连线是画布上的对象：可点选、拖端点改接、从卡片右侧拉出新线、删除。
  // 静态关系来自 data.js 的 related，手动改动存在 localStorage。

  function buildLinks() {
    const out = [];
    const removed = linkOps.removed || [];
    entries.forEach((e) => {
      (e.related || []).forEach((rid) => {
        const key = rid + "->" + e.id;
        if (removed.indexOf(key) !== -1) return;
        if (!canvas.nodes.get(rid) || !canvas.nodes.get(e.id)) return;
        out.push({ from: rid, to: e.id, key: key, origin: "data" });
      });
    });
    (linkOps.added || []).forEach((l) => {
      const key = l.from + "->" + l.to;
      if (removed.indexOf(key) !== -1) return;
      if (!canvas.nodes.get(l.from) || !canvas.nodes.get(l.to)) return;
      out.push({ from: l.from, to: l.to, key: key, origin: "user" });
    });
    return out;
  }

  const anchorY = (n) => n.y + Math.max(30, Math.min(58, n.h * 0.2));

  function columnRight(node) {
    let r = node.x + node.w;
    canvas.nodes.forEach((n) => {
      if (Math.abs(n.x - node.x) < 90) r = Math.max(r, n.x + n.w);
    });
    return r;
  }

  function arrowPath(x, y, fromX, fromY) {
    const ang = Math.atan2(y - fromY, x - fromX) + Math.PI;
    const s = 6.8;
    const p1 = [x + Math.cos(ang - 0.44) * s, y + Math.sin(ang - 0.44) * s];
    const p2 = [x + Math.cos(ang + 0.44) * s, y + Math.sin(ang + 0.44) * s];
    return "M" + x + " " + y + " L" + p1[0] + " " + p1[1] + " L" + p2[0] + " " + p2[1] + " Z";
  }

  /** 给一对卡片算路径 */
  function routeLink(a, b) {
    const aR = a.x + a.w;
    const bR = b.x + b.w;
    const aCx = a.x + a.w / 2;
    const bCx = b.x + b.w / 2;
    const vGap = b.y - (a.y + a.h);
    const y1 = anchorY(a);
    const y2 = anchorY(b);
    let d, sx, sy, ex, ey, cx, cy;

    // 隔了一列以上、而且两张卡大致在同一水平带：从卡片上方绕过去，
    // 否则直线会从中间那列卡片底下穿过，被切成两截。
    const farRight = b.x - aR > 150;
    const farLeft = a.x - bR > 150;
    const sameBand = !(a.y + a.h < b.y - 50 || b.y + b.h < a.y - 50);

    if ((farRight || farLeft) && sameBand) {
      /* 0. 跨多列：走卡片上方的空白带 */
      const topY = Math.min(a.y, b.y) - 46;
      sx = aCx;
      sy = a.y - 2;
      ex = bCx;
      ey = b.y - 2;
      const dir = ex > sx ? 1 : -1;
      const r = Math.min(32, Math.abs(ex - sx) / 2);
      d =
        "M" + sx + " " + sy +
        " C" + sx + " " + (sy - 26) + ", " + sx + " " + topY + ", " + (sx + dir * r) + " " + topY +
        " L" + (ex - dir * r) + " " + topY +
        " C" + ex + " " + topY + ", " + ex + " " + (ey - 26) + ", " + ex + " " + ey;
      cx = ex;
      cy = ey - 26;
    } else if (vGap > -26 && vGap < 118 && Math.abs(aCx - bCx) < 150) {
      /* 1. 上下紧挨着 */
      sx = aCx;
      sy = a.y + a.h + 2;
      ex = bCx;
      ey = b.y - 2;
      cy = (sy + ey) / 2;
      cx = (sx + ex) / 2;
      d = "M" + sx + " " + sy + " C" + sx + " " + cy + "," + ex + " " + cy + "," + ex + " " + ey;
    } else if (b.x >= aR + 8) {
      /* 2. 目标在右 */
      sx = aR + 2;
      sy = y1;
      ex = b.x - 2;
      ey = y2;
      const dx = Math.max(34, Math.min((ex - sx) * 0.55, 120));
      cx = ex - dx;
      cy = y2;
      d = "M" + sx + " " + sy + " C" + (sx + dx) + " " + y1 + "," + cx + " " + y2 + "," + ex + " " + ey;
    } else if (bR + 8 <= a.x) {
      /* 3. 目标在左 */
      sx = a.x - 2;
      sy = y1;
      ex = bR + 2;
      ey = y2;
      const dx = Math.max(34, Math.min((sx - ex) * 0.55, 120));
      cx = ex + dx;
      cy = y2;
      d = "M" + sx + " " + sy + " C" + (sx - dx) + " " + y1 + "," + cx + " " + y2 + "," + ex + " " + ey;
    } else {
      /* 4. 同一列，沿右侧绕 */
      const outer = Math.max(aR, bR, columnRight(a), columnRight(b)) + 18;
      sx = aR + 2;
      sy = y1;
      ex = bR + 2;
      ey = y2;
      cx = outer;
      cy = y2;
      const rr = Math.min(9, Math.abs(ey - sy) / 2, Math.abs(outer - sx) - 1, Math.abs(outer - ex) - 1);
      if (Math.abs(ey - sy) < 18 || rr < 2) {
        d = "M" + sx + " " + sy + " L" + outer + " " + sy + " L" + outer + " " + ey + " L" + ex + " " + ey;
      } else {
        const dir = ey > sy ? 1 : -1;
        d =
          "M" + sx + " " + sy +
          " L" + (outer - rr) + " " + sy +
          " Q" + outer + " " + sy + " " + outer + " " + (sy + dir * rr) +
          " L" + outer + " " + (ey - dir * rr) +
          " Q" + outer + " " + ey + " " + (outer - rr) + " " + ey +
          " L" + ex + " " + ey;
      }
    }
    return { d: d, sx: sx, sy: sy, ex: ex, ey: ey, cx: cx, cy: cy };
  }

  function drawLinks() {
    linksEl.innerHTML = "";

    // SVG 铺满整块内容，连线才能被指针命中
    const all = canvas.getBounds(true) || { minX: 0, minY: 0, maxX: 1200, maxY: 800 };
    const vx = Math.min(all.minX, -40) - 30;
    const vy = Math.min(all.minY, -230) - 20;
    const vw = Math.max(all.maxX - vx + 60, 400);
    const vh = Math.max(all.maxY - vy + 60, 300);
    linksEl.setAttribute("viewBox", vx + " " + vy + " " + vw + " " + vh);
    linksEl.style.left = vx + "px";
    linksEl.style.top = vy + "px";
    linksEl.style.width = vw + "px";
    linksEl.style.height = vh + "px";

    // 时间轴
    if (dateMarks.length) {
      const last = dateMarks[dateMarks.length - 1];
      const line = document.createElementNS(NS, "line");
      line.setAttribute("x1", dateMarks[0].x - 20);
      line.setAttribute("y1", -72);
      line.setAttribute("x2", last.x + 320);
      line.setAttribute("y2", -72);
      line.setAttribute("stroke", "currentColor");
      line.setAttribute("stroke-width", "1");
      line.setAttribute("stroke-dasharray", "1 7");
      line.setAttribute("opacity", "0.5");
      linksEl.appendChild(line);
    }

    linkList = buildLinks();
    linkList.forEach((link) => {
      const a = canvas.nodes.get(link.from);
      const b = canvas.nodes.get(link.to);
      if (!a || !b) return;
      const r = routeLink(a, b);

      const g = document.createElementNS(NS, "g");
      g.setAttribute("class", "link-group" + (selectedLink === link.key ? " is-selected" : ""));
      g.dataset.key = link.key;

      const hit = document.createElementNS(NS, "path");
      hit.setAttribute("class", "link-hit");
      hit.setAttribute("d", r.d);
      g.appendChild(hit);

      const line = document.createElementNS(NS, "path");
      line.setAttribute("class", "link-line");
      line.setAttribute("d", r.d);
      g.appendChild(line);

      const head = document.createElementNS(NS, "path");
      head.setAttribute("class", "link-head");
      head.setAttribute("d", arrowPath(r.ex, r.ey, r.cx, r.cy));
      g.appendChild(head);

      const dot = document.createElementNS(NS, "circle");
      dot.setAttribute("class", "link-dot");
      dot.setAttribute("cx", r.sx);
      dot.setAttribute("cy", r.sy);
      dot.setAttribute("r", "2");
      g.appendChild(dot);

      ["from", "to"].forEach((end) => {
        const h = document.createElementNS(NS, "circle");
        h.setAttribute("class", "link-handle");
        h.dataset.end = end;
        h.setAttribute("cx", end === "from" ? r.sx : r.ex);
        h.setAttribute("cy", end === "from" ? r.sy : r.ey);
        h.setAttribute("r", "5");
        g.appendChild(h);
      });

      linksEl.appendChild(g);
    });
    linksEl.style.color = "var(--line-strong)";
    updateToolbar();
  }

  /** 拖动卡片时只改路径，不重建 DOM */
  function refreshLinkPaths() {
    const groups = linksEl.querySelectorAll(".link-group");
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      const link = linkList.filter((l) => l.key === g.dataset.key)[0];
      if (!link) continue;
      const a = canvas.nodes.get(link.from);
      const b = canvas.nodes.get(link.to);
      if (!a || !b) continue;
      const r = routeLink(a, b);
      const hit = g.querySelector(".link-hit");
      const line = g.querySelector(".link-line");
      const head = g.querySelector(".link-head");
      const dot = g.querySelector(".link-dot");
      const handles = g.querySelectorAll(".link-handle");
      if (hit) hit.setAttribute("d", r.d);
      if (line) line.setAttribute("d", r.d);
      if (head) head.setAttribute("d", arrowPath(r.ex, r.ey, r.cx, r.cy));
      if (dot) {
        dot.setAttribute("cx", r.sx);
        dot.setAttribute("cy", r.sy);
      }
      if (handles[0]) {
        handles[0].setAttribute("cx", r.sx);
        handles[0].setAttribute("cy", r.sy);
      }
      if (handles[1]) {
        handles[1].setAttribute("cx", r.ex);
        handles[1].setAttribute("cy", r.ey);
      }
    }
    updateToolbar();
  }

  /* ---------- 选中与编辑 ---------- */
  function selectLink(key) {
    selectedLink = key;
    Array.prototype.forEach.call(linksEl.querySelectorAll(".link-group"), (g) => {
      if (g.dataset.key === key) g.classList.add("is-selected");
      else g.classList.remove("is-selected");
    });
    updateToolbar();
  }

  function clearSelection() {
    if (!selectedLink) return;
    selectedLink = null;
    Array.prototype.forEach.call(linksEl.querySelectorAll(".link-group.is-selected"), (g) => {
      g.classList.remove("is-selected");
    });
    updateToolbar();
  }

  function selectedGroup() {
    if (!selectedLink) return null;
    const groups = linksEl.querySelectorAll(".link-group");
    for (let i = 0; i < groups.length; i++) {
      if (groups[i].dataset.key === selectedLink) return groups[i];
    }
    return null;
  }

  function updateToolbar() {
    const tb = document.getElementById("linkToolbar");
    if (!tb) return;
    if (!canvas || !selectedLink) {
      tb.hidden = true;
      return;
    }
    const g = selectedGroup();
    if (!g) {
      tb.hidden = true;
      return;
    }
    const line = g.querySelector(".link-line");
    if (!line || typeof line.getTotalLength !== "function") {
      tb.hidden = true;
      return;
    }
    let p;
    try {
      p = line.getPointAtLength(line.getTotalLength() / 2);
    } catch (e) {
      tb.hidden = true;
      return;
    }
    const s = canvas.worldToScreen(p.x, p.y);
    const x = Math.max(90, Math.min(window.innerWidth - 90, s.x));
    const y = Math.max(58, s.y - 12);
    tb.hidden = false;
    tb.style.left = Math.round(x) + "px";
    tb.style.top = Math.round(y) + "px";
  }

  function removeLinkData(key) {
    const before = (linkOps.added || []).length;
    linkOps.added = (linkOps.added || []).filter((l) => l.from + "->" + l.to !== key);
    if (linkOps.added.length === before) {
      if ((linkOps.removed || []).indexOf(key) === -1) linkOps.removed.push(key);
    } else {
      linkOps.removed = (linkOps.removed || []).filter((k) => k !== key);
    }
  }

  function deleteLink(key) {
    removeLinkData(key);
    saveLinks();
    selectedLink = null;
    drawLinks();
    toast("已删除连线");
  }

  function addLink(from, to) {
    if (!from || !to || from === to) return;
    const key = from + "->" + to;
    linkOps.added = (linkOps.added || []).filter((l) => l.from + "->" + l.to !== key);
    linkOps.added.push({ from: from, to: to });
    linkOps.removed = (linkOps.removed || []).filter((k) => k !== key);
    saveLinks();
    drawLinks();
    selectLink(key);
    toast("已连上");
  }

  function rewireLink(key, from, to) {
    if (!from || !to || from === to) return;
    removeLinkData(key);
    const newKey = from + "->" + to;
    linkOps.added = (linkOps.added || []).filter((l) => l.from + "->" + l.to !== newKey);
    linkOps.added.push({ from: from, to: to });
    linkOps.removed = (linkOps.removed || []).filter((k) => k !== newKey);
    saveLinks();
    drawLinks();
    selectLink(newKey);
  }

  function reverseLink(key) {
    const l = linkList.filter((x) => x.key === key)[0];
    if (!l) return;
    rewireLink(key, l.to, l.from);
  }

  /** 从矩形中心朝目标点射出去，落在边上的点 */
  function edgePoint(n, tx, ty) {
    const cx = n.x + n.w / 2;
    const cy = n.y + n.h / 2;
    const dx = tx - cx;
    const dy = ty - cy;
    if (!dx && !dy) return { x: cx, y: cy };
    const sx = dx ? n.w / 2 / Math.abs(dx) : Infinity;
    const sy = dy ? n.h / 2 / Math.abs(dy) : Infinity;
    const k = Math.min(sx, sy);
    return { x: cx + dx * k, y: cy + dy * k };
  }

  function beginTempPath() {
    if (tempPath) tempPath.remove();
    tempPath = document.createElementNS(NS, "path");
    tempPath.setAttribute("class", "link-temp");
    linksEl.appendChild(tempPath);
  }

  function markTarget(id) {
    Array.prototype.forEach.call(nodesEl.querySelectorAll(".node-wrap.is-link-target"), (n) => {
      n.classList.remove("is-link-target");
    });
    if (!id) return;
    const el = nodesEl.querySelector('.node-wrap[data-id="' + cssEsc(id) + '"]');
    if (el) el.classList.add("is-link-target");
  }

  function startLinkDrag(payload) {
    dragLink = payload;
    beginTempPath();
    window.addEventListener("pointermove", onLinkDragMove);
    window.addEventListener("pointerup", onLinkDragUp, { once: true });
  }

  function onLinkDragMove(e) {
    if (!dragLink || !tempPath) return;
    const w = canvas.screenToWorld(e.clientX, e.clientY);
    const f = dragLink.fixed;
    const start = edgePoint(f, w.x, w.y);
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const wrap = el && el.closest ? el.closest(".node-wrap") : null;
    const targetId = wrap ? wrap.dataset.id : null;

    // 落在卡片上时，虚线头吸到那张卡的边缘，而不是钻进卡片里
    let endX = w.x;
    let endY = w.y;
    if (targetId && targetId !== dragLink.fromId) {
      const tn = canvas.nodes.get(targetId);
      if (tn) {
        const p = edgePoint(tn, start.x, start.y);
        endX = p.x;
        endY = p.y;
      }
    }
    tempPath.setAttribute("d", "M" + start.x + " " + start.y + " L" + endX + " " + endY);
    markTarget(targetId);
  }

  function onLinkDragUp(e) {
    window.removeEventListener("pointermove", onLinkDragMove);
    if (tempPath) {
      tempPath.remove();
      tempPath = null;
    }
    markTarget(null);
    const d = dragLink;
    dragLink = null;
    if (!d) return;

    const el = document.elementFromPoint(e.clientX, e.clientY);
    const wrap = el && el.closest ? el.closest(".node-wrap") : null;
    const targetId = wrap ? wrap.dataset.id : null;
    if (!targetId) return;

    if (d.mode === "new") {
      if (targetId === d.fromId) return;
      addLink(d.fromId, targetId);
    } else {
      const other = d.end === "from" ? d.origin.to : d.origin.from;
      if (targetId === other) return;
      if (d.end === "from") rewireLink(d.key, targetId, other);
      else rewireLink(d.key, other, targetId);
    }
  }

  function onLinkPointerDown(e) {
    const group = e.target.closest ? e.target.closest(".link-group") : null;
    if (!group) return;
    e.stopPropagation();
    e.preventDefault();
    const key = group.dataset.key;
    selectLink(key);

    const handle = e.target.closest(".link-handle");
    if (!handle) return;
    const link = linkList.filter((l) => l.key === key)[0];
    if (!link) return;
    const a = canvas.nodes.get(link.from);
    const b = canvas.nodes.get(link.to);
    if (!a || !b) return;
    startLinkDrag({
      mode: "endpoint",
      key: key,
      end: handle.dataset.end,
      origin: link,
      fixed: handle.dataset.end === "from" ? b : a
    });
  }

  function startNewLink(fromId) {
    const a = canvas.nodes.get(fromId);
    if (!a) return;
    clearSelection();
    startLinkDrag({ mode: "new", fromId: fromId, fixed: a });
  }

  /* ---------- 筛选 ---------- */
  const state = { kinds: new Set(), tags: new Set(), q: "" };
  let firstHit = null;
  let flyTimer = 0;
  let tagsExpanded = false;
  const TAG_LIMIT = 6;
  const tagLimit = () => (window.innerWidth < 960 ? 4 : TAG_LIMIT);

  function renderChips() {
    const kc = $("#kindChips");
    kc.innerHTML = "";
    KIND_ORDER.forEach((key) => {
      const k = kindOf(key);
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip";
      b.dataset.kind = key;
      b.setAttribute("aria-pressed", "false");
      b.style.setProperty("--kind", k.color);
      b.innerHTML = '<span class="dot"></span>' + esc(k.label);
      b.addEventListener("click", () => toggle(state.kinds, key, b));
      kc.appendChild(b);
    });
    renderTagChips();
  }

  function renderTagChips() {
    const tc = $("#tagChips");
    tc.innerHTML = "";
    const weight = (tag) => entries.filter((e) => (e.tags || []).indexOf(tag) !== -1).length;
    const sorted = allTags.slice().sort((a, b) => weight(b) - weight(a) || a.localeCompare(b, "zh"));
    const limit = tagLimit();
    const list = tagsExpanded ? sorted : sorted.slice(0, limit);

    list.forEach((tag) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip tag";
      b.dataset.tag = tag;
      b.setAttribute("aria-pressed", state.tags.has(tag) ? "true" : "false");
      b.textContent = tag;
      b.addEventListener("click", () => toggle(state.tags, tag, b));
      tc.appendChild(b);
    });

    if (sorted.length > limit) {
      const more = document.createElement("button");
      more.type = "button";
      more.className = "chip more";
      more.textContent = tagsExpanded ? "收起" : "+" + (sorted.length - limit);
      more.addEventListener("click", () => {
        tagsExpanded = !tagsExpanded;
        renderTagChips();
      });
      tc.appendChild(more);
    }
  }

  function toggle(set, key, btn) {
    if (set.has(key)) set.delete(key);
    else set.add(key);
    btn.setAttribute("aria-pressed", set.has(key) ? "true" : "false");
    applyFilters(true);
  }

  function haystack(e) {
    const k = kindOf(e.kind);
    return [
      e.title,
      e.summary,
      plain(e.body),
      (e.tags || []).join(" "),
      k.label,
      e.date,
      STATUSES[e.status] || ""
    ]
      .join(" ")
      .toLowerCase();
  }

  function applyFilters(allowFly) {
    const q = state.q.trim().toLowerCase();
    const terms = q ? q.split(/\s+/) : [];
    let hit = 0;
    let first = null;

    entries.forEach((e) => {
      const wrap = nodesEl.querySelector('.node-wrap[data-id="' + cssEsc(e.id) + '"]');
      if (!wrap) return;
      const matchQ = !terms.length || terms.every((t) => haystack(e).includes(t));
      const matchK = !state.kinds.size || state.kinds.has(e.kind);
      const matchT = !state.tags.size || (e.tags || []).some((t) => state.tags.has(t));
      const on = matchQ && matchK && matchT;

      wrap.classList.toggle("is-dim", !on);
      wrap.classList.toggle("is-hit", on && (!!q || state.kinds.size > 0 || state.tags.size > 0));
      if (on) {
        hit++;
        if (!first) first = e.id;
      }
    });

    firstHit = first;
    const active = !!q || state.kinds.size > 0 || state.tags.size > 0;
    $("#searchClear").hidden = !q;
    $("#btnResetFilter").hidden = !active;
    $("#empty").hidden = hit !== 0 || !active;

    const days = new Set(entries.map((e) => e.date)).size;
    const last = entries.length ? fmtMD(entries[entries.length - 1].date) : "—";
    $("#statText").textContent = active
      ? hit + " / " + entries.length + " 条匹配"
      : entries.length + " 条记录 · " + days + " 天 · 最近 " + last;

    if (allowFly && first) scheduleFly(first);
    canvas.drawMinimap();
  }

  function scheduleFly(id) {
    clearTimeout(flyTimer);
    flyTimer = setTimeout(() => {
      const n = canvas.nodes.get(id);
      if (!n) return;
      const v = canvas.getViewBounds();
      const visible = n.x + n.w > v.minX + 40 && n.x < v.maxX - 40 && n.y + n.h > v.minY + 40 && n.y < v.maxY - 40;
      if (!visible) {
        canvas.focus(n.x + n.w / 2, n.y + Math.min(n.h / 2, 160), Math.max(canvas.k, 0.62));
      }
    }, 620);
  }

  function resetFilters() {
    state.kinds.clear();
    state.tags.clear();
    state.q = "";
    $("#searchInput").value = "";
    $$(".chip[aria-pressed='true']").forEach((c) => c.setAttribute("aria-pressed", "false"));
    applyFilters(false);
    canvas.fit(contentBounds(), 70);
  }

  /* ---------- 详情面板 ---------- */
  const panel = $("#panel");
  const panelBody = $("#panelBody");
  const panelKicker = $("#panelKicker");
  const scrim = $("#scrim");

  let panelOpenedAt = 0;

  function openPanel(kicker, html) {
    panelOpenedAt = Date.now();
    panelKicker.textContent = kicker;
    panelBody.innerHTML = html;
    panelBody.scrollTop = 0;
    panel.classList.add("is-open");
    panel.setAttribute("aria-hidden", "false");
    scrim.hidden = false;
    requestAnimationFrame(() => scrim.classList.add("is-on"));
    $$(".node-wrap.is-open").forEach((n) => n.classList.remove("is-open"));
    document.body.classList.add("panel-open");
  }

  function closePanel() {
    panel.classList.remove("is-open");
    panel.setAttribute("aria-hidden", "true");
    scrim.classList.remove("is-on");
    document.body.classList.remove("panel-open");
    setTimeout(() => {
      if (!panel.classList.contains("is-open")) scrim.hidden = true;
    }, 380);
    $$(".node-wrap.is-open").forEach((n) => n.classList.remove("is-open"));
  }

  function openDetail(id) {
    const e = byId.get(id);
    if (!e) return;
    const k = kindOf(e.kind);
    const d = parseDate(e.date);
    const imgs = e.images || [];

    const wrap = nodesEl.querySelector('.node-wrap[data-id="' + cssEsc(id) + '"]');
    if (wrap) wrap.classList.add("is-open");

    const bodyHTML = e.body ? '<div class="detail-body">' + mdLite(e.body) + "</div>" : "";

    const galleryHTML = imgs.length
      ? '<div class="detail-gallery">' +
        imgs
          .map(
            (img, i) =>
              '<figure class="shot" data-i="' + i + '" style="margin:0">' +
              '<img src="' + esc(img.src) + '" alt="' + esc(img.caption || e.title) + '" loading="lazy">' +
              (img.caption ? "<figcaption>" + esc(img.caption) + "</figcaption>" : "") +
              "</figure>"
          )
          .join("") +
        "</div>"
      : "";

    const tagsHTML = (e.tags || []).length
      ? '<div class="detail-tags">' + e.tags.map((t) => '<span class="t">#' + esc(t) + "</span>").join("") + "</div>"
      : "";

    const linksHTML = (e.links || []).length
      ? '<div class="detail-links">' +
        e.links
          .map(
            (l) =>
              '<a href="' + esc(l.href) + '" target="_blank" rel="noopener">' + esc(l.label) +
              '<svg viewBox="0 0 24 24" style="width:11px;height:11px"><path d="M7 17 17 7M9 7h8v8"/></svg></a>'
          )
          .join("") +
        "</div>"
      : "";

    const relHTML = (e.related || []).length
      ? '<div class="detail-rel"><span class="rel-label">承接自</span>' +
        (e.related || [])
          .map((rid) => {
            const r = byId.get(rid);
            if (!r) return "";
            return '<button type="button" data-goto="' + esc(rid) + '">← ' + esc(r.title) + "</button>";
          })
          .join("") +
        "</div>"
      : "";

    const statusHTML =
      e.status && STATUSES[e.status]
        ? '<span class="node-status" data-s="' + esc(e.status) + '" style="font-size:11px"><i></i>' + esc(STATUSES[e.status]) + "</span>"
        : "";

    openPanel(
      "条目 · " + e.date,
      '<span class="detail-kind" style="--kind:' + esc(k.color) + '"><span class="dot"></span>' + esc(k.label) + "</span>" +
        '<h2 class="detail-title">' + esc(e.title) + "</h2>" +
        '<div class="detail-meta">' +
        "<span>" + d.getFullYear() + " 年 " + (d.getMonth() + 1) + " 月 " + d.getDate() + " 日</span>" +
        '<span class="sep"></span><span>' + WEEK[d.getDay()] + "</span>" +
        (e.time ? '<span class="sep"></span><span>' + esc(e.time) + "</span>" : "") +
        (statusHTML ? '<span class="sep"></span>' + statusHTML : "") +
        "</div>" +
        (e.summary ? '<p style="margin:16px 0 0;font-size:13px;line-height:1.8;color:var(--fg-faint)">' + esc(e.summary) + "</p>" : "") +
        bodyHTML +
        galleryHTML +
        tagsHTML +
        linksHTML +
        relHTML
    );

    $$("[data-goto]", panelBody).forEach((btn) => {
      btn.addEventListener("click", () => {
        const gotoId = btn.dataset.goto;
        closePanel();
        const n = canvas.nodes.get(gotoId);
        if (n) canvas.focus(n.x + n.w / 2, n.y + 120, Math.max(canvas.k, 0.8));
        setTimeout(() => openDetail(gotoId), 480);
      });
    });

    $$(".detail-gallery .shot", panelBody).forEach((fig) => {
      fig.addEventListener("click", () => openLightbox(imgs, Number(fig.dataset.i)));
    });
  }

  function openReleases() {
    const groups = (RELEASES || [])
      .slice()
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .map((r) => {
        const items = (r.items || [])
          .map(
            (it) =>
              '<li><span class="rel-tag" data-t="' + esc(it.type || "added") + '">' +
              ({ added: "新增", improved: "改进", fixed: "修复" }[it.type] || "变更") +
              "</span><span>" + esc(it.text) + "</span></li>"
          )
          .join("");
        return (
          '<div class="rel-item">' +
          '<div class="rel-head"><span class="rel-ver">' + esc(r.version) + "</span>" +
          '<span class="rel-date">' + esc(r.date) + "</span></div>" +
          (r.title ? '<p class="rel-title">' + esc(r.title) + "</p>" : "") +
          '<ul class="rel-list">' + items + "</ul></div>"
        );
      })
      .join("");

    openPanel(
      "变更记录 · " + (RELEASES || []).length + " 个版本",
      '<div class="rel-group">' + groups + "</div>" +
        '<div class="rel-foot">当前版本 <code>' + esc((RELEASES && RELEASES[0] && RELEASES[0].version) || "—") + "</code><br>" +
        "内容维护在 <code>assets/js/data.js</code>，提交后自动更新。</div>"
    );
  }

  /* ---------- 灯箱 ---------- */
  const lb = $("#lightbox");
  let lbList = [];
  let lbIndex = 0;

  function openLightbox(images, index) {
    if (!images || !images.length) return;
    const i = Math.max(0, Math.min(index || 0, images.length - 1));
    // 指针与键盘两条路径都可能触发，已打开同一张就不再重播
    if (lb.classList.contains("is-open") && lbList === images && lbIndex === i) return;
    lbList = images;
    lbIndex = i;
    paintLightbox();
    lb.classList.add("is-open");
    lb.setAttribute("aria-hidden", "false");
  }

  function paintLightbox() {
    const img = lbList[lbIndex] || {};
    const el = $("#lbImage");
    el.src = img.src || "";
    el.alt = img.caption || "";
    $("#lbCaption").textContent = img.caption || "";
    $("#lbCount").textContent = lbList.length > 1 ? lbIndex + 1 + " / " + lbList.length : "";
    $("#lbCount").hidden = lbList.length <= 1;
    $("#lbPrev").hidden = lbList.length <= 1;
    $("#lbNext").hidden = lbList.length <= 1;
  }

  function stepLightbox(dir) {
    if (lbList.length <= 1) return;
    lbIndex = (lbIndex + dir + lbList.length) % lbList.length;
    paintLightbox();
  }

  function closeLightbox() {
    lb.classList.remove("is-open");
    lb.setAttribute("aria-hidden", "true");
  }

  /* ---------- 视图切换 / 工具栏 ---------- */
  function tidy() {
    layoutStore = {};
    try {
      localStorage.removeItem(LS_LAYOUT);
    } catch (e) {
      /* 忽略 */
    }
    layoutAll(false);
    canvas.fit(contentBounds(), 70);
    toast("已按日期重新排列");
  }

  function copyLayout() {
    const map = {};
    canvas.nodes.forEach((n, id) => {
      map[id] = { x: Math.round(n.x), y: Math.round(n.y) };
    });
    let out = "const POSITIONS = " + JSON.stringify(map, null, 2) + ";";
    if ((linkOps.added || []).length || (linkOps.removed || []).length) {
      out += "\n\nconst LINKS = " + JSON.stringify(linkOps, null, 2) + ";";
    }
    copyText(out);
  }

  /* ---------- 主题 ---------- */
  function setTheme(t) {
    document.documentElement.dataset.theme = t;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", t === "dark" ? "#0b0d10" : "#e7e1d5");
    try {
      localStorage.setItem(LS_THEME, t);
    } catch (e) {
      /* 忽略 */
    }
    setTimeout(() => canvas.drawMinimap(), 60);
  }

  /* ---------- 事件绑定 ---------- */
  function bind() {
    $("#siteTitle").textContent = SITE.title || "无限画布";
    $("#siteSub").textContent = SITE.subtitle || "";
    document.title = (SITE.title || "无限画布") + " · 产出日志";

    const input = $("#searchInput");
    let qTimer = 0;
    input.addEventListener("input", () => {
      state.q = input.value;
      clearTimeout(qTimer);
      qTimer = setTimeout(() => applyFilters(true), 180);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && firstHit) {
        const n = canvas.nodes.get(firstHit);
        if (n) canvas.focus(n.x + n.w / 2, n.y + 120, Math.max(canvas.k, 0.72));
        clearTimeout(flyTimer);
      }
      if (e.key === "Escape") {
        input.value = "";
        state.q = "";
        applyFilters(false);
        input.blur();
      }
    });

    $("#searchClear").addEventListener("click", () => {
      input.value = "";
      state.q = "";
      applyFilters(false);
      input.focus();
    });

    $("#btnResetFilter").addEventListener("click", resetFilters);
    $("#emptyReset").addEventListener("click", resetFilters);
    $("#btnReleases").addEventListener("click", openReleases);
    $("#panelClose").addEventListener("click", closePanel);
    scrim.addEventListener("click", () => {
      // 移动端 tap 的合成 click 可能落在刚出现的遮罩上，忽略开面板瞬间的点击
      if (Date.now() - panelOpenedAt < 420) return;
      closePanel();
    });

    $("#btnTheme").addEventListener("click", () => {
      setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
    });

    $("#btnTidy").addEventListener("click", tidy);
    $("#btnCopyLayout").addEventListener("click", copyLayout);

    /* 连线：点选、拖端点、拉新线、删除 */
    linksEl.addEventListener("pointerdown", onLinkPointerDown);

    viewport.addEventListener("pointerdown", (e) => {
      if (!e.target.closest || !e.target.closest(".link-group")) clearSelection();
    });

    const linkBar = $("#linkToolbar");
    linkBar.addEventListener("pointerdown", (e) => e.stopPropagation());
    linkBar.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-act]");
      if (!btn || !selectedLink) return;
      if (btn.dataset.act === "delete") deleteLink(selectedLink);
      else if (btn.dataset.act === "reverse") reverseLink(selectedLink);
    });

    $$(".hud.zoom button").forEach((b) => {
      b.addEventListener("click", () => {
        const z = b.dataset.zoom;
        if (z === "in") canvas.zoomAt(1.25, null, null, true);
        else if (z === "out") canvas.zoomAt(0.8, null, null, true);
        else if (z === "fit") canvas.fit(contentBounds(), 70);
        else if (z === "reset") canvas.zoomTo(1, null, null, true);
      });
    });

    $("#lbClose").addEventListener("click", closeLightbox);
    $("#lbPrev").addEventListener("click", (e) => {
      e.stopPropagation();
      stepLightbox(-1);
    });
    $("#lbNext").addEventListener("click", (e) => {
      e.stopPropagation();
      stepLightbox(1);
    });
    lb.addEventListener("click", (e) => {
      if (e.target === lb || e.target.classList.contains("lb-figure")) closeLightbox();
    });

    document.addEventListener("keydown", (e) => {
      const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);

      if (e.key === "Escape") {
        if (lb.classList.contains("is-open")) return closeLightbox();
        if (panel.classList.contains("is-open")) return closePanel();
        if (selectedLink) return clearSelection();
      }

      if (lb.classList.contains("is-open")) {
        if (e.key === "ArrowLeft") stepLightbox(-1);
        if (e.key === "ArrowRight") stepLightbox(1);
        return;
      }

      if (typing) {
        if (e.key === "Escape") document.activeElement.blur();
        return;
      }

      if ((e.key === "Delete" || e.key === "Backspace") && selectedLink) {
        e.preventDefault();
        deleteLink(selectedLink);
        return;
      }

      if (e.key === "/") {
        e.preventDefault();
        $("#searchInput").focus();
        $("#searchInput").select();
      } else if (e.key === "0") {
        canvas.fit(contentBounds(), 70);
      } else if (e.key === "+" || e.key === "=") {
        canvas.zoomAt(1.25, null, null, true);
      } else if (e.key === "-") {
        canvas.zoomAt(0.8, null, null, true);
      }
    });

    window.addEventListener("resize", () => {
      clearTimeout(bind._r);
      bind._r = setTimeout(() => {
        canvas.drawMinimap();
        if (!tagsExpanded) renderTagChips();
      }, 200);
    });

    // 首次进页面几秒后收起操作提示
    setTimeout(() => $("#hint").classList.add("is-hidden"), 7000);
  }

  function focusLatest() {
    if (!dateMarks.length) {
      canvas.fit(contentBounds(), 70, false);
      return;
    }
    const vw = canvas.viewport.clientWidth;
    const vh = canvas.viewport.clientHeight;
    const k = vw >= 1280 ? 1 : vw >= 900 ? 0.92 : vw >= 620 ? 0.86 : 0.82;

    // 只有一列时居中，否则靠右对齐最新一天
    if (dateMarks.length === 1) {
      const only = dateMarks[0];
      canvas.setTransform(
        vw / 2 - (only.x + 150) * 0.92,
        Math.max(120, vh * 0.2),
        0.92,
        false
      );
      return;
    }

    const last = dateMarks[dateMarks.length - 1];
    const rightPad = Math.min(Math.max(vw * 0.18, 48), 262);
    canvas.setTransform(vw - rightPad - (last.x + 300) * k, Math.max(120, vh * 0.26), k, false);
  }

  /* ---------- 启动 ---------- */
  function boot() {
    renderChips();
    render();
    bind();

    // 等一帧，确保字体与图片占位已参与布局，再测量高度
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        entries.forEach((e) => canvas.measureNode(e.id));
        layoutAll(!viewSaved);

        if (viewSaved && typeof viewSaved.tx === "number") {
          canvas.setTransform(viewSaved.tx, viewSaved.ty, viewSaved.k, false);
        } else {
          focusLatest();
        }
        applyFilters(false);
        canvas.drawMinimap();
      });
    });

    // 图片加载完成后高度会变，重排一次未手动定位的卡片
    window.addEventListener("load", () => {
      entries.forEach((e) => canvas.measureNode(e.id));
      layoutAll(false);
    });
  }

  boot();
})();
