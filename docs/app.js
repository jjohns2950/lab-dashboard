/* AI Lab Monitor: renders docs/data/kpis.json. Plain SVG, no dependencies. */
(function () {
  "use strict";

  var SLOT = { openai: 1, anthropic: 2, google: 3, meta: 4, xai: 5, mistral: 6, deepseek: 7, alibaba: 8 };
  var NS = "http://www.w3.org/2000/svg";
  var tip = document.getElementById("tip");
  var root = document.querySelector(".viz-root");

  function color(id) { return getComputedStyle(root).getPropertyValue("--s" + (SLOT[id] || 1)).trim(); }
  function el(tag, attrs, parent) {
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function h(tag, text, parent, cls) {
    var n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (cls) n.className = cls;
    if (parent) parent.appendChild(n);
    return n;
  }
  var compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
  var fmt = {
    num: function (v) { return v == null ? "–" : compact.format(v); },
    usd: function (v) { return v == null ? "–" : "$" + compact.format(v); },
    pct: function (v) { return v == null ? "–" : (v * 100).toFixed(1) + "%"; },
    eci: function (v) { return v == null ? "–" : v.toFixed(1); },
    tok: function (v) { return v == null ? "–" : v >= 1e6 ? (v / 1e6).toFixed(2) + "M" : Math.round(v / 1e3) + "K"; },
    mil: function (v) { return v == null ? "–" : (v / 1e6).toFixed(2) + "M"; },
    int: function (v) { return v == null ? "–" : String(Math.round(v)); },
    price: function (v) { return v == null ? "–" : "$" + (v < 1 ? v.toFixed(2) : v.toFixed(2).replace(/\.00$/, "")); },
    date: function (s) {
      if (!s) return "–";
      var d = new Date(s.length <= 10 ? s + "T00:00:00Z" : s);
      return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
    }
  };

  /* ---------- tooltip ---------- */
  function showTip(evt, rows, title) {
    tip.textContent = "";
    if (title) h("div", title, tip, "s");
    rows.forEach(function (r) {
      var row = h("div", null, tip, "row");
      if (r.color) { var k = h("span", null, row, "k"); k.style.background = r.color; }
      h("strong", r.value, row);
      h("span", r.label, row, "s");
    });
    tip.hidden = false;
    var x = evt.clientX, y = evt.clientY;
    if (x == null && evt.target && evt.target.getBoundingClientRect) {
      var b = evt.target.getBoundingClientRect(); x = b.right; y = b.top;
    }
    var w = tip.offsetWidth, ht = tip.offsetHeight;
    tip.style.left = Math.min(x + 14, window.innerWidth - w - 8) + "px";
    tip.style.top = Math.max(8, Math.min(y + 14, window.innerHeight - ht - 8)) + "px";
  }
  function hideTip() { tip.hidden = true; }

  /* ---------- horizontal bar chart (one measure, labs as rows) ---------- */
  function barChart(target, labs, get, opts) {
    var node = document.getElementById(target);
    node.textContent = "";
    var rows = labs.map(function (l) { return { lab: l, v: get(l) }; });
    var have = rows.filter(function (r) { return r.v && r.v.value != null; }).sort(function (a, b) { return (b.v.value - a.v.value) || a.lab.name.localeCompare(b.lab.name); });
    var missing = rows.filter(function (r) { return !(r.v && r.v.value != null); });
    var all = have.concat(opts.hideMissing ? [] : missing);
    var W = 348, labelW = 114, valW = 62, rowH = 28, barH = 16, top = 4;
    var H = top + all.length * rowH + 4;
    var svg = el("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": opts.title || target }, node);
    var max = opts.max != null ? opts.max : Math.max.apply(null, have.map(function (r) { return opts.range ? opts.range(r.v)[1] : r.v.value; }).concat([0]));
    var min = opts.min || 0;
    var plotW = W - labelW - valW;
    function sx(v) { return Math.max(2, (v - min) / ((max - min) || 1) * plotW); }
    el("line", { x1: labelW, x2: labelW, y1: 0, y2: H, "class": "axis" }, svg);
    all.forEach(function (r, i) {
      var y = top + i * rowH;
      var t = el("text", { x: labelW - 8, y: y + rowH / 2 + 4, "text-anchor": "end", "class": "lbl" }, svg);
      t.textContent = opts.rowLabel && r.v && r.v.value != null ? opts.rowLabel(r.lab, r.v) : r.lab.name;
      if (!(r.v && r.v.value != null)) {
        var m = el("text", { x: labelW + 8, y: y + rowH / 2 + 4, "class": "muted" }, svg);
        m.textContent = opts.missingText || "no data";
        return;
      }
      var w = sx(r.v.value), y0 = y + (rowH - barH) / 2, rr = Math.min(4, w / 2);
      // square at the baseline, 4px rounded data-end
      var d = "M" + labelW + "," + y0 + "h" + (w - rr) + "a" + rr + "," + rr + " 0 0 1 " + rr + "," + rr +
              "v" + (barH - 2 * rr) + "a" + rr + "," + rr + " 0 0 1 " + (-rr) + "," + rr + "h" + (-(w - rr)) + "z";
      var bar = el("path", { d: d, fill: color(r.lab.id), "class": "bar", tabindex: "0" }, svg);
      var end = w;
      if (opts.range) {
        var rg = opts.range(r.v), x0 = labelW + sx(rg[0]), x1 = labelW + sx(rg[1]), ym = y + rowH / 2;
        el("path", { d: "M" + x0 + "," + ym + "H" + x1 + "M" + x0 + "," + (ym - 4) + "v8M" + x1 + "," + (ym - 4) + "v8", fill: "none", "class": "range" }, svg);
        end = Math.max(w, x1 - labelW);
      }
      var v = el("text", { x: labelW + end + 6, y: y + rowH / 2 + 4, "class": "val" }, svg);
      v.textContent = opts.label(r.v);
      var tipRows = function () { return opts.tip ? opts.tip(r.lab, r.v) : [{ value: opts.label(r.v), label: r.lab.name, color: color(r.lab.id) }]; };
      var on = function (e) { showTip(e, tipRows(), opts.title); };
      bar.addEventListener("pointermove", on);
      bar.addEventListener("focus", on);
      bar.addEventListener("pointerleave", hideTip);
      bar.addEventListener("blur", hideTip);
      var hit = el("rect", { x: labelW, y: y, width: plotW + valW, height: rowH, fill: "transparent" }, svg);
      hit.addEventListener("pointermove", on);
      hit.addEventListener("pointerleave", hideTip);
    });
    if (opts.source) caption(node, opts.source, opts.showFetched);
  }

  var DATA = null;
  function caption(node, key, showFetched) {
    var s = DATA && DATA.sources[key];
    if (!s) return;
    var when = s.as_of ? ", data as of " + fmt.date(s.as_of) : showFetched ? ", fetched " + fmt.date(s.fetched_at) : "";
    var p = h("p", null, node, "cap");
    p.appendChild(document.createTextNode("Source: " + (SHORT[key] || s.credit) + when));
  }
  var SHORT = { epoch_benchmarks: "Epoch AI", epoch_models: "Epoch AI", epoch_companies: "Epoch AI", epoch_compute: "Epoch AI", epoch_hiring: "Epoch AI", arena: "Arena leaderboard",
                prices: "LiteLLM price file", downloads: "pypistats.org and npm", huggingface: "Hugging Face", openrouter: "OpenRouter", sec: "SEC EDGAR" };
  var LICENSE_URL = { "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/", "MIT": "https://github.com/BerriAI/litellm/blob/main/LICENSE" };
  function monthsOld(d) { return d ? (Date.now() - Date.parse(d + "T00:00:00Z")) / (1000 * 3600 * 24 * 30.4) : 0; }
  function monthYear(d) { return new Date(d + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }); }

  /* ---------- ECI frontier line chart ---------- */
  function eciChart(data) {
    var node = document.getElementById("eci-chart");
    var legend = document.getElementById("eci-legend");
    var start = "2023-01-01";
    var labs = data.labs;
    var series = {};
    labs.forEach(function (l) { series[l.id] = []; });
    data.eci_series.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).forEach(function (r) {
      var s = series[r.lab];
      if (!s) return;
      var best = s.length ? s[s.length - 1].v : -Infinity;
      if (r.eci > best) s.push({ d: r.date, v: r.eci, m: r.model });
    });
    var visible = {};
    labs.forEach(function (l) { visible[l.id] = true; });

    var t0 = Date.parse(start), t1 = Date.parse(data.generated_at);
    function draw() {
      node.textContent = "";
      var W = 1100, H = 340, ml = 44, mr = 16, mt = 10, mb = 28;
      var pts = [];
      labs.forEach(function (l) { if (visible[l.id]) series[l.id].forEach(function (p) { if (Date.parse(p.d) >= t0) pts.push(p.v); }); });
      var lo = Math.floor((Math.min.apply(null, pts.length ? pts : [100]) - 5) / 10) * 10;
      var hi = Math.ceil((Math.max.apply(null, pts.length ? pts : [180]) + 2) / 10) * 10;
      var svg = el("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Capability frontier by lab over time" }, node);
      function sx(t) { return ml + (t - t0) / (t1 - t0) * (W - ml - mr); }
      function sy(v) { return mt + (hi - v) / (hi - lo) * (H - mt - mb); }
      for (var g = lo; g <= hi; g += 10) {
        el("line", { x1: ml, x2: W - mr, y1: sy(g), y2: sy(g), "class": "gridline" }, svg);
        var tl = el("text", { x: ml - 8, y: sy(g) + 4, "text-anchor": "end" }, svg); tl.textContent = g;
      }
      el("line", { x1: ml, x2: W - mr, y1: H - mb, y2: H - mb, "class": "axis" }, svg);
      for (var yr = 2023; yr <= new Date(t1).getUTCFullYear(); yr++) {
        var tx = sx(Date.parse(yr + "-01-01"));
        var xl = el("text", { x: tx, y: H - 8, "text-anchor": "middle" }, svg); xl.textContent = yr;
      }
      // build step paths: value held until the next improvement, extended to today
      labs.forEach(function (l) {
        if (!visible[l.id]) return;
        var s = series[l.id];
        if (!s.length) return;
        var before = s.filter(function (p) { return Date.parse(p.d) < t0; });
        var path = [], cur = before.length ? before[before.length - 1].v : null;
        if (cur != null) path.push([t0, cur]);
        s.forEach(function (p) {
          var t = Date.parse(p.d);
          if (t < t0) return;
          if (cur != null) path.push([t, cur]);
          path.push([t, p.v]);
          cur = p.v;
        });
        if (cur == null) return;
        path.push([t1, cur]);
        var d = path.map(function (q, i) { return (i ? "L" : "M") + sx(q[0]).toFixed(1) + "," + sy(q[1]).toFixed(1); }).join("");
        el("path", { d: d, fill: "none", stroke: color(l.id), "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);
        var last = path[path.length - 1];
        el("circle", { cx: sx(last[0]), cy: sy(last[1]), r: 4, fill: color(l.id), stroke: "var(--surface-1)", "stroke-width": 2 }, svg);
      });
      // crosshair + one tooltip listing every lab at that date
      var cross = el("line", { y1: mt, y2: H - mb, "class": "crosshair", visibility: "hidden" }, svg);
      var hit = el("rect", { x: ml, y: mt, width: W - ml - mr, height: H - mt - mb, fill: "transparent" }, svg);
      hit.addEventListener("pointermove", function (e) {
        var b = svg.getBoundingClientRect();
        var x = (e.clientX - b.left) / b.width * W;
        var t = t0 + (x - ml) / (W - ml - mr) * (t1 - t0);
        cross.setAttribute("x1", x); cross.setAttribute("x2", x); cross.setAttribute("visibility", "visible");
        var rows = [];
        labs.forEach(function (l) {
          if (!visible[l.id]) return;
          var best = null;
          series[l.id].forEach(function (p) { if (Date.parse(p.d) <= t) best = p; });
          if (best) rows.push({ v: best.v, value: best.v.toFixed(1), label: l.name + " · " + best.m, color: color(l.id) });
        });
        rows.sort(function (a, b) { return b.v - a.v; });
        showTip(e, rows, new Date(t).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }));
      });
      hit.addEventListener("pointerleave", function () { cross.setAttribute("visibility", "hidden"); hideTip(); });
    }

    legend.textContent = "";
    labs.forEach(function (l) {
      var b = h("button", null, legend);
      b.setAttribute("aria-pressed", "true");
      b.title = "Show or hide " + l.name;
      var k = h("span", null, b, "key"); k.style.background = color(l.id);
      h("span", l.name, b);
      b.addEventListener("click", function () {
        visible[l.id] = !visible[l.id];
        b.setAttribute("aria-pressed", String(visible[l.id]));
        draw();
      });
    });
    draw();

    var tbl = document.getElementById("eci-table");
    tbl.textContent = "";
    var hr = h("tr", null, h("thead", null, tbl));
    ["Lab", "Best ECI", "Confidence interval", "Model", "Date"].forEach(function (c) { h("th", c, hr); });
    var tb = h("tbody", null, tbl);
    labs.slice().sort(function (a, b) { return ((b.eci || {}).value || 0) - ((a.eci || {}).value || 0); }).forEach(function (l) {
      var tr = h("tr", null, tb), e = l.eci || {};
      labCell(tr, l);
      h("td", fmt.eci(e.value), tr);
      h("td", e.ci ? fmt.eci(e.ci[0]) + "–" + fmt.eci(e.ci[1]) : "–", tr);
      h("td", e.model || "–", tr, "text");
      h("td", fmt.date(e.date), tr);
    });
  }

  function labCell(tr, l) {
    var td = h("td", null, tr);
    var sw = h("span", null, td, "swatch"); sw.style.background = color(l.id);
    td.appendChild(document.createTextNode(l.name));
  }

  /* ---------- scorecard ---------- */
  function scorecard(data) {
    var cols = [
      ["ECI", function (l) { return l.eci; }, fmt.eci],
      ["Arena", function (l) { return l.arena; }, function (v) { return Math.round(v); }],
      ["GPQA Diamond", function (l) { return l.gpqa_diamond; }, fmt.pct],
      ["FrontierMath T4", function (l) { return l.frontiermath; }, fmt.pct],
      ["Max input, tokens", function (l) { return l.context; }, fmt.tok],
      ["Releases, 12 mo", function (l) { return l.releases_12m; }, fmt.int],
      ["Price in / out, $/M", function (l) { return l.price ? { value: l.price.output, model: l.price.key, text: fmt.price(l.price.input) + " / " + fmt.price(l.price.output) } : null; }, null],
      ["Compute, H100e (est.)", function (l) { return l.compute; }, fmt.mil],
      ["SDK downloads, 7 d", function (l) { return l.sdk_week; }, fmt.num],
      ["HF downloads, 30 d", function (l) { return l.hf_30d; }, fmt.num],
      ["OpenRouter tokens, 30 d", function (l) { return l.token_share; }, fmt.pct],
      ["Valuation", function (l) { return l.valuation; }, fmt.usd],
      ["Ann. revenue", function (l) { return l.revenue; }, fmt.usd],
      ["Equity raised", function (l) { return l.funding; }, fmt.usd]
    ];
    var tbl = document.getElementById("scorecard");
    tbl.textContent = "";
    var hr = h("tr", null, h("thead", null, tbl));
    h("th", "Lab", hr);
    cols.forEach(function (c) { h("th", c[0], hr); });
    var tb = h("tbody", null, tbl);
    data.labs.forEach(function (l) {
      var tr = h("tr", null, tb);
      labCell(tr, l);
      cols.forEach(function (c) {
        var v = c[1](l);
        var td = h("td", null, tr);
        if (!v || v.value == null) { td.textContent = "–"; td.className = "na"; return; }
        td.textContent = v.text || c[2](v.value);
        var t = [v.model, v.date ? fmt.date(v.date) : null].filter(Boolean).join(" · ");
        if (v.window) t = "Calculated · in the daily top 50 on " + v.days + " of " + v.window + " days";
        if (v.method === "estimate") t = "Epoch estimate, 90% range " + fmt.mil(v.range[0]) + "–" + fmt.mil(v.range[1]) + " · " + t;
        if (v.rank) t = "Rank " + v.rank + " · " + t;
        if (v.kind) t = v.kind + " · " + t;
        if (v.type) t = v.type + " · " + t;
        if (v.ipo && v.ipo.proceeds) t = "Includes " + fmt.usd(v.ipo.proceeds) + " raised at IPO";
        if (t) td.title = t;
      });
    });
  }

  /* ---------- SEC small multiples ---------- */
  function secChart(data) {
    var node = document.getElementById("sec-chart");
    node.textContent = "";
    var maxV = 0;
    data.sec.forEach(function (c) { c.capex.quarters.forEach(function (q) { maxV = Math.max(maxV, q.value); }); });
    data.sec.forEach(function (c) {
      var box = h("div", null, node, "mini");
      h("h4", c.company, box);
      h("p", c.role, box);
      var W = 200, H = 120, mb = 18, mt = 16, n = c.capex.quarters.length || 1, slot = W / n, bw = Math.min(16, slot - 4);
      var svg = el("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": c.company + " quarterly capital expenditure" }, box);
      el("line", { x1: 0, x2: W, y1: H - mb, y2: H - mb, "class": "axis" }, svg);
      c.capex.quarters.forEach(function (q, i) {
        var hgt = q.value / maxV * (H - mb - mt), x = i * slot + (slot - bw) / 2, y = H - mb - hgt, rr = Math.min(4, bw / 2, hgt / 2);
        var d = "M" + x + "," + (H - mb) + "v" + (-(hgt - rr)) + "a" + rr + "," + rr + " 0 0 1 " + rr + "," + (-rr) +
                "h" + (bw - 2 * rr) + "a" + rr + "," + rr + " 0 0 1 " + rr + "," + rr + "v" + (hgt - rr) + "z";
        var calc = q.method === "calculated";
        var p = el("path", { d: d, fill: calc ? "none" : "var(--seq)", stroke: calc ? "var(--seq)" : "none", "stroke-width": calc ? 1.5 : 0, "class": "bar", tabindex: "0" }, svg);
        var on = function (e) {
          showTip(e, [{ value: "$" + (q.value / 1e9).toFixed(1) + "B", label: "quarter ending " + fmt.date(q.end), color: "var(--seq)" },
                      { value: calc ? "Calculated" : "Reported", label: q.form + (q.filed ? " filed " + fmt.date(q.filed) : "") }], c.company + " capex");
        };
        p.addEventListener("pointermove", on); p.addEventListener("focus", on);
        p.addEventListener("pointerleave", hideTip); p.addEventListener("blur", hideTip);
      });
      var last = c.capex.quarters[c.capex.quarters.length - 1];
      if (last) {
        var lt = el("text", { x: W, y: 11, "text-anchor": "end", "class": "val" }, svg);
        lt.textContent = "$" + (last.value / 1e9).toFixed(1) + "B latest";
        var q0 = el("text", { x: 0, y: H - 3 }, svg); q0.textContent = fmt.date(c.capex.quarters[0].end).replace(/ \d+,/, "");
        var q1 = el("text", { x: W, y: H - 3, "text-anchor": "end" }, svg); q1.textContent = fmt.date(last.end).replace(/ \d+,/, "");
      }
    });

    var tbl = document.getElementById("sec-table");
    tbl.textContent = "";
    var hr = h("tr", null, h("thead", null, tbl));
    ["Company", "Quarter ending", "Revenue", "Capex", "Capex method", "SEC tag (capex)"].forEach(function (c) { h("th", c, hr); });
    var tb = h("tbody", null, tbl);
    data.sec.forEach(function (c) {
      var rev = {};
      c.revenue.quarters.forEach(function (q) { rev[q.end] = q; });
      c.capex.quarters.slice().reverse().forEach(function (q) {
        var tr = h("tr", null, tb);
        h("td", c.company, tr);
        h("td", fmt.date(q.end), tr);
        h("td", rev[q.end] ? "$" + (rev[q.end].value / 1e9).toFixed(1) + "B" : "–", tr);
        h("td", "$" + (q.value / 1e9).toFixed(1) + "B", tr);
        h("td", q.method, tr);
        h("td", c.capex.tag || "–", tr);
      });
    });
  }

  /* ---------- sources, status, meta ---------- */
  var SOURCE_NAMES = {
    epoch_benchmarks: "Capabilities index, GPQA Diamond, FrontierMath",
    arena: "Arena rating",
    epoch_models: "Notable releases",
    epoch_companies: "Valuation, revenue, equity raised",
    epoch_compute: "AI compute in use",
    epoch_hiring: "Open job postings",
    prices: "API prices, maximum input",
    downloads: "SDK downloads",
    huggingface: "Open-weight downloads",
    openrouter: "Share of OpenRouter tokens",
    sec: "Capital expenditure"
  };

  function sources(data) {
    var tbl = document.getElementById("sources");
    tbl.textContent = "";
    var hr = h("tr", null, h("thead", null, tbl));
    ["Used for", "Source", "License", "Data as of", "Fetched", "Notes"].forEach(function (c) { h("th", c, hr); });
    var tb = h("tbody", null, tbl);
    Object.keys(SOURCE_NAMES).forEach(function (k) {
      var s = data.sources[k];
      var tr = h("tr", null, tb);
      h("td", SOURCE_NAMES[k], tr);
      var td = h("td", null, tr);
      if (s) { var a = h("a", s.credit || s.name, td); a.href = s.url; a.rel = "noopener"; } else { td.textContent = "Not yet fetched"; }
      var lic = h("td", null, tr);
      if (s && LICENSE_URL[s.license]) { var la = h("a", s.license, lic); la.href = LICENSE_URL[s.license]; la.rel = "noopener"; }
      else lic.textContent = s ? s.license : "–";
      h("td", s && s.as_of ? fmt.date(s.as_of) : "–", tr);
      h("td", s ? fmt.date(s.fetched_at) : "–", tr);
      h("td", s && s.notes ? s.notes : "", tr);
    });
  }

  function status(data) {
    var row = document.getElementById("status");
    row.textContent = "";
    Object.keys(SOURCE_NAMES).forEach(function (k) {
      var st = data.status[k];
      if (!st || st.ok) return;
      var chip = h("span", null, row, "chip");
      var ic = h("span", null, chip, "icon"); ic.style.background = data.sources[k] ? "var(--warning)" : "var(--critical)";
      h("span", (data.sources[k] ? "Stale: " : "Missing: ") + SOURCE_NAMES[k] +
        (data.sources[k] ? " (last updated " + fmt.date(st.last_success || data.sources[k].fetched_at) + ")" : " (source unavailable)"), chip);
    });
  }

  function render(data) {
    DATA = data;
    var meta = document.getElementById("meta");
    meta.textContent = "Updated " + new Date(data.generated_at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC";
    status(data);
    scorecard(data);
    eciChart(data);
    var L = data.labs;
    barChart("bar-arena", L, function (l) { return l.arena; }, {
      title: "Arena rating", min: Math.min.apply(null, L.filter(function (l) { return l.arena; }).map(function (l) { return l.arena.value; }).concat([1300])) - 50,
      label: function (v) { return Math.round(v.value) + (v.rank ? " (#" + v.rank + ")" : ""); },
      tip: function (l, v) { return [{ value: Math.round(v.value) + " (rank " + v.rank + ")", label: l.name, color: color(l.id) }, { value: v.model, label: "published " + fmt.date(v.date) }]; },
      missingText: "not yet fetched", source: "arena"
    });
    var pctTip = function (l, v) { return [{ value: fmt.pct(v.value), label: l.name, color: color(l.id) }, { value: v.model, label: "released " + fmt.date(v.date) }]; };
    barChart("bar-gpqa", L, function (l) { return l.gpqa_diamond; }, { title: "GPQA Diamond", max: 1, label: function (v) { return fmt.pct(v.value); }, tip: pctTip, source: "epoch_benchmarks" });
    barChart("bar-fm", L, function (l) { return l.frontiermath; }, { title: "FrontierMath", max: 1, label: function (v) { return fmt.pct(v.value); }, tip: pctTip, source: "epoch_benchmarks" });
    barChart("bar-context", L, function (l) { return l.context; }, {
      title: "Maximum input tokens", label: function (v) { return fmt.tok(v.value); }, source: "prices", showFetched: true,
      tip: function (l, v) { return [{ value: v.value.toLocaleString("en-US"), label: l.name, color: color(l.id) }, { value: "", label: v.model }]; }
    });
    var finTip = function (l, v) { return [{ value: fmt.usd(v.value), label: l.name, color: color(l.id) }, { value: fmt.date(v.date), label: [v.kind, v.type, v.confidence ? "confidence: " + v.confidence.toLowerCase() : ""].filter(Boolean).join(", ") }]; };
    var staleLabel = function (l, v) { return monthsOld(v.date) > 6 ? l.name + " (" + monthYear(v.date) + ")" : l.name; };
    barChart("bar-val", L, function (l) { return l.valuation; }, { title: "Valuation", hideMissing: true, label: function (v) { return fmt.usd(v.value); }, tip: finTip, source: "epoch_companies",
      rowLabel: function (l, v) { return v.kind === "IPO" ? l.name + " (IPO)" : staleLabel(l, v); } });
    barChart("bar-rev", L, function (l) { return l.revenue; }, { title: "Annualized revenue", hideMissing: true, label: function (v) { return fmt.usd(v.value); }, tip: finTip, source: "epoch_companies", rowLabel: staleLabel });
    barChart("bar-price", L, function (l) { return l.price ? { value: l.price.output, p: l.price } : null; }, {
      title: "Output price per million tokens", label: function (v) { return fmt.price(v.value); }, source: "prices",
      tip: function (l, v) { return [{ value: fmt.price(v.p.output) + " out", label: l.name, color: color(l.id) }, { value: fmt.price(v.p.input) + " in", label: v.p.key }]; }
    });
    var computeDate = (data.sources.epoch_compute || {}).as_of;
    if (computeDate) document.getElementById("h-compute").textContent = "AI compute in use, end of " + computeDate.slice(0, 4);
    barChart("bar-compute", L, function (l) { return l.compute; }, {
      title: "AI compute in use (H100 equivalents, estimate)", label: function (v) { return fmt.mil(v.value); }, range: function (v) { return v.range; },
      missingText: data.sources.epoch_compute ? "no estimate" : "not yet fetched", source: "epoch_compute",
      tip: function (l, v) {
        var rows = [{ value: fmt.mil(v.value), label: v.entity + ", median estimate", color: color(l.id) },
                    { value: fmt.mil(v.range[0]) + "–" + fmt.mil(v.range[1]), label: "90% range" }];
        if (v.previous != null) rows.push({ value: fmt.mil(v.previous), label: "end of " + v.previous_date.slice(0, 4) });
        return rows;
      }
    });
    barChart("bar-hiring", L, function (l) { return l.open_roles; }, {
      title: "Open job postings", hideMissing: true, label: function (v) { return v.value.toLocaleString("en-US"); }, source: "epoch_hiring",
      tip: function (l, v) {
        return [{ value: v.value.toLocaleString("en-US"), label: l.name + ", " + fmt.date(v.date), color: color(l.id) }].concat(
          Object.keys(v.categories).filter(function (c) { return v.categories[c]; }).map(function (c) { return { value: String(v.categories[c]), label: c }; }));
      }
    });
    barChart("bar-sdk", L, function (l) { return l.sdk_week; }, {
      title: "SDK downloads", label: function (v) { return fmt.num(v.value); }, missingText: "no official SDK", source: "downloads",
      tip: function (l, v) {
        var rows = [{ value: fmt.num(v.value), label: l.name + ", total", color: color(l.id) }];
        Object.keys(v.pypi || {}).forEach(function (p) { rows.push({ value: fmt.num(v.pypi[p]), label: "PyPI " + p }); });
        Object.keys(v.npm || {}).forEach(function (p) { rows.push({ value: fmt.num(v.npm[p]), label: "npm " + p }); });
        return rows;
      }
    });
    barChart("bar-hf", L, function (l) { return l.hf_30d; }, {
      title: "Open-weight downloads", label: function (v) { return fmt.num(v.value); }, missingText: "no open-weight models", source: "huggingface",
      tip: function (l, v) { return [{ value: fmt.num(v.value), label: l.name + " (" + v.models + " models)", color: color(l.id) }, { value: v.top ? fmt.num(v.top.downloads) : "–", label: v.top ? "top: " + v.top.id : "" }]; }
    });
    barChart("bar-rel", L, function (l) { return l.releases_12m; }, {
      title: "Notable releases", label: function (v) { return String(v.value); }, source: "epoch_models",
      tip: function (l, v) { return [{ value: String(v.value), label: l.name, color: color(l.id) }, { value: "", label: (v.models || []).slice(0, 6).join(", ") + ((v.models || []).length > 6 ? ", …" : "") }]; }
    });
    barChart("bar-tokens", L, function (l) { return l.token_share; }, {
      title: "Share of OpenRouter tokens (calculated)", label: function (v) { return fmt.pct(v.value); }, missingText: data.sources.openrouter ? "not in daily top 50" : "not yet fetched", source: "openrouter",
      tip: function (l, v) { return [{ value: fmt.pct(v.value), label: l.name + ", " + fmt.num(v.tokens) + " tokens", color: color(l.id) },
                                     { value: v.days + " of " + v.window, label: "days in the daily top 50" },
                                     { value: "", label: "top: " + v.top.id }]; }
    });
    secChart(data);
    sources(data);
    document.getElementById("foot").textContent =
      "Data credits: Epoch AI (CC BY 4.0); Arena (CC BY 4.0); LiteLLM (MIT); U.S. SEC EDGAR; pypistats.org; npm, Inc.; Hugging Face; OpenRouter (openrouter.ai, CC BY 4.0). " +
      "Changes made to the source data: the best value per lab is selected, and download totals, token shares, release counts, open-posting totals and single-quarter SEC values are calculated. " +
      "Company figures from Epoch are compiled from media reports and are not audited.";
  }

  fetch("data/kpis.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(render)
    .catch(function (e) {
      var row = document.getElementById("status");
      row.textContent = "";
      h("span", "Could not load data: " + e.message, row, "chip");
    });
})();
