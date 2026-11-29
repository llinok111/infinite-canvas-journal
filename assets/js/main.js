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
    onTransform: (tx, ty, k) => {
      $("#zoomValue").textContent = Math.round(k * 100) + "%";
      saveView();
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
  function drawLinks() {
    const NS = "http://www.w3.org/2000/svg";
    linksEl.innerHTML = "";

    // 时间轴：一条贯穿的水平点线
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

    // 锚点落在卡片外侧靠上，避开圆角，也不贴住标题行
    const anchorY = (n) => n.y + Math.max(30, Math.min(58, n.h * 0.2));

    // 同一列里最靠右的边缘，用于绕行时不压到任何一张卡片
    function columnRight(node) {
      let r = node.x + node.w;
      canvas.nodes.forEach((n) => {
        if (Math.abs(n.x - node.x) < 90) r = Math.max(r, n.x + n.w);
      });
      return r;
    }

    function arrow(x, y, fromX, fromY) {
      const ang = Math.atan2(y - fromY, x - fromX) + Math.PI;
      const s = 6.8;
      const p1 = [x + Math.cos(ang - 0.44) * s, y + Math.sin(ang - 0.44) * s];
      const p2 = [x + Math.cos(ang + 0.44) * s, y + Math.sin(ang + 0.44) * s];
      return "M" + x + " " + y + " L" + p1[0] + " " + p1[1] + " L" + p2[0] + " " + p2[1] + " Z";
    }

    entries.forEach((e) => {
      (e.related || []).forEach((rid) => {
        const a = canvas.nodes.get(rid);
        const b = canvas.nodes.get(e.id);
        if (!a || !b || a === b) return;

        const aR = a.x + a.w;
        const bR = b.x + b.w;
        const aCx = a.x + a.w / 2;
        const bCx = b.x + b.w / 2;
        const vGap = b.y - (a.y + a.h);
        const y1 = anchorY(a);
        const y2 = anchorY(b);

        let d, sx, sy, ex, ey, cx, cy;

        if (vGap > -26 && vGap < 118 && Math.abs(aCx - bCx) < 150) {
          /* 1. 上下紧挨着：直接竖着连一小段 */
          sx = aCx;
          sy = a.y + a.h + 2;
          ex = bCx;
          ey = b.y - 2;
          cy = (sy + ey) / 2;
          cx = (sx + ex) / 2;
          d = "M" + sx + " " + sy + " C" + sx + " " + cy + "," + ex + " " + cy + "," + ex + " " + ey;
        } else if (b.x >= aR + 8) {
          /* 2. 目标在右：a 右侧 → b 左侧 */
          sx = aR + 2;
          sy = y1;
          ex = b.x - 2;
          ey = y2;
          const dx = Math.max(34, Math.min((ex - sx) * 0.55, 120));
          cx = ex - dx;
          cy = y2;
          d = "M" + sx + " " + sy + " C" + (sx + dx) + " " + y1 + "," + cx + " " + y2 + "," + ex + " " + ey;
        } else if (bR + 8 <= a.x) {
          /* 3. 目标在左：a 左侧 → b 右侧 */
          sx = a.x - 2;
          sy = y1;
          ex = bR + 2;
          ey = y2;
          const dx = Math.max(34, Math.min((sx - ex) * 0.55, 120));
          cx = ex + dx;
          cy = y2;
          d = "M" + sx + " " + sy + " C" + (sx - dx) + " " + y1 + "," + cx + " " + y2 + "," + ex + " " + ey;
        } else {
          /* 4. 同一列（中间可能还夹着别的卡片）：沿列右侧走直角引线绕过去 */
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

        const path = document.createElementNS(NS, "path");
        path.setAttribute("d", d);
        path.setAttribute("fill", "none");
        path.style.stroke = "var(--fg-dim)";
        path.setAttribute("stroke-width", "1.3");
        path.setAttribute("stroke-linecap", "round");
        path.setAttribute("opacity", "0.6");
        linksEl.appendChild(path);

        const head = document.createElementNS(NS, "path");
        head.setAttribute("d", arrow(ex, ey, cx, cy));
        head.style.fill = "var(--fg-dim)";
        head.setAttribute("opacity", "0.72");
        linksEl.appendChild(head);

        const dot = document.createElementNS(NS, "circle");
        dot.setAttribute("cx", sx);
        dot.setAttribute("cy", sy);
        dot.setAttribute("r", "2");
        dot.style.fill = "var(--fg-dim)";
        dot.setAttribute("opacity", "0.6");
        linksEl.appendChild(dot);
      });
    });
    linksEl.style.color = "var(--line-strong)";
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
    copyText("const POSITIONS = " + JSON.stringify(map, null, 2) + ";");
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
    const last = dateMarks[dateMarks.length - 1];
    const vw = canvas.viewport.clientWidth;
    const vh = canvas.viewport.clientHeight;
    const k = vw >= 1280 ? 1 : vw >= 900 ? 0.92 : vw >= 620 ? 0.86 : 0.82;
    const rightPad = Math.min(Math.max(vw * 0.18, 48), 262);
    const tx = vw - rightPad - (last.x + 300) * k;
    const ty = Math.max(120, vh * 0.26);
    canvas.setTransform(tx, ty, k, false);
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
