/* AI Lab Monitor: renders docs/data/kpis.json. Plain SVG, no dependencies. */
(function () {
  "use strict";

  // Two letters inside each dot, so a lab is never identified by color alone.
  var ABBR = { openai: "OA", anthropic: "An", google: "Go", meta: "Me", xai: "xA", mistral: "Mi", deepseek: "DS", alibaba: "Al" };
  var SHORT_NAME = { google: "Google", mistral: "Mistral", alibaba: "Alibaba" };
  var NS = "http://www.w3.org/2000/svg";
  var tip = document.getElementById("tip");

  function color(id) { return "var(--t-" + id + ")"; }       // tiles, dots, swatches
  function lineColor(id) { return "var(--s-" + id + ")"; }   // lines on the page ground
  function short(l) { return SHORT_NAME[l.id] || l.name; }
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
    usd: function (v) { return v == null ? "–" : "$" + (v >= 1e12 ? (v / 1e12).toFixed(2).replace(/\.?0+$/, "") + "T" : compact.format(v)); },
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

  function bindTip(node, rows, title) {
    var on = function (e) { showTip(e, rows(), title); };
    node.addEventListener("pointermove", on);
    node.addEventListener("focus", on);
    node.addEventListener("click", on);
    node.addEventListener("pointerleave", hideTip);
    node.addEventListener("blur", hideTip);
  }
  // a tap leaves the tooltip open; the next tap elsewhere, a scroll or Escape closes it
  document.addEventListener("pointerdown", hideTip);
  window.addEventListener("scroll", hideTip, { passive: true });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") hideTip(); });

  /* ---------- lab tiles ---------- */
  function bestSoFar(data) {
    var series = {};
    data.labs.forEach(function (l) { series[l.id] = []; });
    data.eci_series.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).forEach(function (r) {
      var s = series[r.lab];
      if (s && (!s.length || r.eci > s[s.length - 1].v)) s.push({ d: r.date, v: r.eci, m: r.model });
    });
    return series;
  }
  // [time, value] corners of a step line from t0 to t1, starting at the best score already held at t0
  function steps(s, t0, t1) {
    var pts = [], cur = null;
    s.forEach(function (p) {
      var t = Date.parse(p.d);
      if (t > t0) {
        if (cur != null) { if (!pts.length) pts.push([t0, cur]); pts.push([t, cur]); }
        pts.push([t, p.v]);
      }
      cur = p.v;
    });
    if (cur != null) { if (!pts.length) pts.push([t0, cur]); pts.push([t1, cur]); }
    return pts;
  }
  function byCapability(labs) {
    return labs.slice().sort(function (a, b) { return ((b.eci || {}).value || 0) - ((a.eci || {}).value || 0) || a.name.localeCompare(b.name); });
  }
  function tiles(data) {
    var node = document.getElementById("tiles");
    node.textContent = "";
    var series = bestSoFar(data), t0 = Date.parse("2025-01-01"), t1 = Date.parse(data.generated_at), W = 300, H = 88, lo = 100, hi = 185;
    byCapability(data.labs).forEach(function (l) {
      var box = h("article", null, node, "tile"), e = l.eci || {};
      box.style.background = color(l.id);
      h("h2", short(l), box);
      var big = h("div", null, box, "big"), parts = e.value == null ? ["–"] : fmt.eci(e.value).split(".");
      big.appendChild(document.createTextNode(parts[0]));
      if (parts[1]) h("small", "." + parts[1], big);
      h("p", e.model ? e.model + ", " + monthYear(e.date) : "No score yet", box);
      var dl = h("dl", null, box);
      var row = function (k, v) { h("dt", k, dl); h("dd", v, dl); };
      row("Arena rank", l.arena && l.arena.rank ? String(l.arena.rank) : "–");
      row("Revenue" + (l.revenue && monthsOld(l.revenue.date) > 6 ? ", " + monthYear(l.revenue.date) : ""),
          l.revenue ? fmt.usd(l.revenue.value) : data.sources.epoch_companies ? "n/a" : "–");
      row("Output price", l.price ? fmt.price(l.price.output) : "–");
      var pts = steps(series[l.id], t0, t1);
      if (!pts.length) return;
      var svg = el("svg", { viewBox: "0 0 " + W + " " + H, preserveAspectRatio: "none", "aria-hidden": "true" }, box);
      var d = pts.map(function (q, i) {
        return (i ? "L" : "M") + ((q[0] - t0) / (t1 - t0) * W).toFixed(1) + "," + Math.min(H, (hi - q[1]) / (hi - lo) * H).toFixed(1);
      }).join("");
      el("path", { d: d + "V" + H + "H" + ((pts[0][0] - t0) / (t1 - t0) * W).toFixed(1) + "Z", fill: "#111", opacity: 0.16 }, svg);
      el("path", { d: d, fill: "none", stroke: "#111", "stroke-width": 3, "vector-effect": "non-scaling-stroke" }, svg);
    });
    credit("tiles-src", ["epoch_benchmarks", "epoch_companies", "arena", "prices"]);
  }
  // "Sources: Epoch AI (Dec 25, 2026), ..." for text blocks outside the strips
  function credit(id, keys) {
    var seen = {}, out = [];
    keys.forEach(function (k) {
      var s = DATA.sources[k];
      if (!s) return;
      var t = SHORT[k] + " (" + (s.as_of ? "" : "fetched ") + fmt.date(s.as_of || s.fetched_at) + ")";
      if (!seen[t]) { seen[t] = 1; out.push(t); }
    });
    document.getElementById(id).textContent = out.length ? (out.length > 1 ? "Sources: " : "Source: ") + out.join(", ") + "." : "";
  }

  /* ---------- strip: one measure, one dot per lab, lowest to highest ---------- */
  var DOT = 32;
  function names(rows) {
    var n = rows.map(function (r) { return short(r.lab); });
    return n.length < 2 ? n.join("") : n.slice(0, -1).join(", ") + " and " + n[n.length - 1];
  }
  function stripChart(target, labs, get, opts) {
    var node = document.getElementById(target);
    node.textContent = "";
    var rows = labs.map(function (l) { return { lab: l, v: get(l) }; });
    var have = rows.filter(function (r) { return r.v && r.v.value != null; })
      .sort(function (a, b) { return (a.v.value - b.v.value) || a.lab.name.localeCompare(b.lab.name); });
    var missing = rows.filter(function (r) { return !(r.v && r.v.value != null); });
    if (have.length) {
      var line = h("div", null, node, opts.range ? "line ranged" : "line");
      var lows = have.map(function (r) { return opts.range ? opts.range(r.v)[0] : r.v.value; });
      var highs = have.map(function (r) { return opts.range ? opts.range(r.v)[1] : r.v.value; });
      var lo = Math.min.apply(null, lows), hi = Math.max.apply(null, highs);
      var pos = function (v) { return hi > lo ? (v - lo) / (hi - lo) * 100 : 50; };
      var gap = (DOT + 1) / (line.clientWidth || 600) * 100;
      var lanes = [];   // rightmost dot in each lane; a dot that would overlap drops to the next lane
      have.forEach(function (r) {
        var x = pos(r.v.value), k = 0;
        if (opts.range) k = lanes.length;
        else while (k < lanes.length && x - lanes[k] < gap) k++;
        lanes[k] = x;
        if (opts.range) {
          var rg = opts.range(r.v), band = h("span", null, line, "band");
          band.style.cssText = "left:" + pos(rg[0]) + "%;width:" + (pos(rg[1]) - pos(rg[0])) + "%;top:" + k * DOT + "px";
          band.style.background = color(r.lab.id);
          // the value sits beside the band, on whichever side has room
          var tag = h("span", opts.label(r.v), line, "tag"), right = pos(rg[1]) < 75;
          tag.style.top = k * DOT + "px";
          tag.style[right ? "left" : "right"] = "calc(" + (right ? pos(rg[1]) : 100 - pos(rg[0])) + "% + 10px)";
        }
        var b = h("button", ABBR[r.lab.id] || r.lab.name.slice(0, 2), line, "dot");
        b.type = "button";
        b.style.left = x + "%"; b.style.top = k * DOT + "px"; b.style.background = color(r.lab.id);
        b.setAttribute("aria-label", r.lab.name + ": " + opts.label(r.v));
        bindTip(b, function () { return opts.tip ? opts.tip(r.lab, r.v) : [{ value: opts.label(r.v), label: r.lab.name, color: color(r.lab.id) }]; }, opts.title);
      });
      line.style.height = lanes.length * DOT + "px";
      if (!opts.range) {
        var min = have[0].v, max = have[have.length - 1].v;
        var at = function (v) { return have.filter(function (r) { return r.v.value === v.value; }); };
        var ends = h("div", null, node, "ends");
        if (max.value > min.value) h("span", names(at(min)) + " " + opts.label(min), ends);
        h("span", names(at(max)) + " " + opts.label(max), ends);
      }
    }
    var notes = [];
    var old = have.filter(function (r) { return opts.dated && monthsOld(r.v.date) > 6; });
    if (old.length) notes.push("More than six months old: " + old.map(function (r) { return short(r.lab) + " (" + monthYear(r.v.date) + ")"; }).join(", "));
    if (missing.length && !opts.hideMissing) notes.push(names(missing) + ": " + (opts.missingText || "no data"));
    if (opts.source) { var c = caption(opts.source); if (c) notes.push(c); }
    if (notes.length) h("p", notes.join(". ") + ".", node, "cap");
  }

  var DATA = null;
  function caption(key) {
    var s = DATA && DATA.sources[key];
    if (!s) return "";
    var when = s.as_of ? ", data as of " + fmt.date(s.as_of) : ", fetched " + fmt.date(s.fetched_at);
    return "Source: " + (SHORT[key] || s.credit) + when;
  }
  var SHORT = { epoch_benchmarks: "Epoch AI", epoch_models: "Epoch AI", epoch_companies: "Epoch AI", epoch_compute: "Epoch AI", epoch_hiring: "Epoch AI", arena: "Arena leaderboard",
                prices: "LiteLLM price file", downloads: "pypistats.org and npm", huggingface: "Hugging Face", openrouter: "OpenRouter", ramp: "Ramp AI Index", sec: "SEC EDGAR" };
  var LICENSE_URL = { "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/", "MIT": "https://github.com/BerriAI/litellm/blob/main/LICENSE" };
  function monthsOld(d) { return d ? (Date.now() - Date.parse(d + "T00:00:00Z")) / (1000 * 3600 * 24 * 30.4) : 0; }
  function monthYear(d) { return new Date(d + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }); }

  /* ---------- capability line chart ---------- */
  var eciStart = 2025, eciHidden = {};
  function eciChart(data) {
    var node = document.getElementById("eci-chart");
    var legend = document.getElementById("eci-legend");
    var labs = byCapability(data.labs), series = bestSoFar(data);
    var t1 = Date.parse(data.generated_at);
    function draw() {
      node.textContent = "";
      var t0 = Date.parse(eciStart + "-01-01");
      var W = node.clientWidth || 1100, narrow = W < 600, H = narrow ? 420 : 500, ml = 36, mr = narrow ? 128 : 150, mt = 12, mb = 30;
      var lines = labs.filter(function (l) { return !eciHidden[l.id]; }).map(function (l) { return { lab: l, pts: steps(series[l.id], t0, t1) }; })
        .filter(function (x) { return x.pts.length; });
      var vals = [];
      lines.forEach(function (x) { x.pts.forEach(function (p) { vals.push(p[1]); }); });
      if (!vals.length) vals = [120, 180];
      var lo = Math.floor(Math.min.apply(null, vals) / 10) * 10, hi = Math.ceil((Math.max.apply(null, vals) + 1) / 10) * 10;
      var svg = el("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Best Epoch Capabilities Index score per lab since " + eciStart }, node);
      function sx(t) { return ml + (t - t0) / (t1 - t0) * (W - ml - mr); }
      function sy(v) { return mt + (hi - v) / (hi - lo) * (H - mt - mb); }
      for (var g = lo; g <= hi; g += hi - lo > 80 ? 20 : 10) {
        el("line", { x1: ml, x2: W - mr, y1: sy(g), y2: sy(g), "class": "gridline" }, svg);
        el("text", { x: 0, y: sy(g) + 5, "class": "tick" }, svg).textContent = g;
      }
      for (var yr = eciStart; yr <= new Date(t1).getUTCFullYear(); yr++) {
        el("text", { x: sx(Date.parse(yr + "-01-01")), y: H - 6, "class": "tick" }, svg).textContent = yr;
      }
      lines.slice().reverse().forEach(function (x) {
        el("path", { d: x.pts.map(function (q, i) { return (i ? "L" : "M") + sx(q[0]).toFixed(1) + "," + sy(q[1]).toFixed(1); }).join(""),
          fill: "none", stroke: lineColor(x.lab.id), "stroke-width": narrow ? 2.5 : 3.5, "stroke-linejoin": "round" }, svg);
      });
      // name each line at its end, pushing labels apart where scores are close
      var y = -Infinity;
      var ends = lines.map(function (x) { return { x: x, at: sy(x.pts[x.pts.length - 1][1]) }; }).sort(function (a, b) { return a.at - b.at; });
      ends.forEach(function (e) { y = Math.max(e.at, y + 19); e.y = y; });
      var over = Math.max(0, y - (H - mb));
      ends.forEach(function (e) {
        var x0 = W - mr, ty = e.y - over;
        el("path", { d: "M" + (x0 + 3) + "," + e.at + "L" + (x0 + 14) + "," + ty, stroke: lineColor(e.x.lab.id), "stroke-width": 2, fill: "none" }, svg);
        var t = el("text", { x: x0 + 19, y: ty + 5 }, svg);
        t.textContent = short(e.x.lab) + " " + fmt.eci(e.x.lab.eci ? e.x.lab.eci.value : e.x.pts[e.x.pts.length - 1][1]);
      });
      var cross = el("line", { y1: mt, y2: H - mb, "class": "crosshair", visibility: "hidden" }, svg);
      var hit = el("rect", { x: ml, y: mt, width: W - ml - mr, height: H - mt - mb, fill: "transparent" }, svg);
      var on = function (e) {
        var x = Math.max(ml, Math.min(W - mr, e.clientX - svg.getBoundingClientRect().left));
        var t = t0 + (x - ml) / (W - ml - mr) * (t1 - t0);
        cross.setAttribute("x1", x); cross.setAttribute("x2", x); cross.setAttribute("visibility", "visible");
        var rows = [];
        lines.forEach(function (ln) {
          var best = null;
          series[ln.lab.id].forEach(function (p) { if (Date.parse(p.d) <= t) best = p; });
          if (best) rows.push({ v: best.v, value: best.v.toFixed(1), label: short(ln.lab) + ", " + best.m, color: color(ln.lab.id) });
        });
        rows.sort(function (a, b) { return b.v - a.v; });
        showTip(e, rows, new Date(t).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }));
      };
      hit.addEventListener("pointermove", on);
      hit.addEventListener("click", on);
      hit.addEventListener("pointerleave", function () { cross.setAttribute("visibility", "hidden"); hideTip(); });
    }
    [2025, 2023].forEach(function (yr) {
      var b = document.getElementById("range-" + yr);
      b.setAttribute("aria-pressed", String(eciStart === yr));
      b.onclick = function () { eciStart = yr; eciChart(data); };
    });

    legend.textContent = "";
    labs.forEach(function (l) {
      var b = h("button", null, legend);
      b.setAttribute("aria-pressed", String(!eciHidden[l.id]));
      b.type = "button";
      b.title = "Show or hide " + l.name;
      var k = h("i", null, b); k.style.background = lineColor(l.id);
      h("span", short(l), b);
      b.addEventListener("click", function () {
        eciHidden[l.id] = !eciHidden[l.id];
        b.setAttribute("aria-pressed", String(!eciHidden[l.id]));
        draw();
      });
    });
    draw();
    credit("eci-src", ["epoch_benchmarks"]);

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
      ["APEX-Agents", function (l) { return l.apex_agents; }, fmt.pct],
      ["FrontierMath T4", function (l) { return l.frontiermath; }, fmt.pct],
      ["Max input, tokens", function (l) { return l.context; }, fmt.tok],
      ["Releases, 12 mo", function (l) { return l.releases_12m; }, fmt.int],
      ["Price in / out, $/M", function (l) { return l.price ? { value: l.price.output, model: l.price.key, text: fmt.price(l.price.input) + " / " + fmt.price(l.price.output) } : null; }, null],
      ["Compute, H100e (est.)", function (l) { return l.compute; }, fmt.mil],
      ["SDK downloads, 7 d", function (l) { return l.sdk_week; }, fmt.num],
      ["HF downloads, 30 d", function (l) { return l.hf_30d; }, fmt.num],
      ["Businesses paying (Ramp)", function (l) { return l.paying_businesses; }, fmt.pct],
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
    byCapability(data.labs).forEach(function (l) {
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
        if (v.stderr && l.apex_agents === v) t = "Standard error " + (v.stderr * 100).toFixed(1) + " points · " + t;
        if (v.rank) t = "Rank " + v.rank + " · " + t;
        if (v.kind) t = v.kind + " · " + t;
        if (v.type) t = v.type + " · " + t;
        if (v.ipo && v.ipo.proceeds) t = "Includes " + fmt.usd(v.ipo.proceeds) + " raised at IPO";
        if (t) td.title = t;
      });
    });
  }

  /* ---------- capital expenditure as a share of operating cash flow ---------- */
  function ratioChart(data) {
    var node = document.getElementById("ratio-chart");
    node.textContent = "";
    var rows = data.sec.map(function (c) {
      var t = (c.capex_ratio || {}).trailing_4q || [], last = t[t.length - 1] || null;
      // show nothing rather than an older period if the latest four quarters have no valid ratio
      var latest = c.capex.quarters[c.capex.quarters.length - 1];
      if (last && latest && last.end !== latest.end) last = null;
      var before = last && t.filter(function (q) { var d = (Date.parse(last.end) - Date.parse(q.end)) / 864e5; return d > 350 && d < 380; })[0];
      return { c: c, now: last, before: before || null };
    }).sort(function (a, b) { return (b.now ? b.now.value : -1) - (a.now ? a.now.value : -1); });
    if (!rows.some(function (r) { return r.now; })) { h("p", "Not yet fetched.", node, "note"); return; }
    var max = 1;
    rows.forEach(function (r) { [r.now, r.before].forEach(function (q) { if (q) max = Math.max(max, q.value); }); });
    max *= 1.04;
    var whole = function (v) { return Math.round(v * 100) + "%"; }, bn = function (v) { return "$" + (v / 1e9).toFixed(1) + "B"; };
    rows.forEach(function (r) {
      var box = h("div", null, node, "ratio");
      h("b", r.c.company, box);
      var track = h("div", null, box, "track"), val = h("div", null, box, "val");
      h("span", null, track, "full").style.left = 100 / max + "%";
      if (!r.now) { val.textContent = "No ratio for the latest four quarters"; return; }
      var bar = h("button", null, track, "bar");
      bar.type = "button";
      bar.style.width = r.now.value / max * 100 + "%";
      bar.setAttribute("aria-label", r.c.company + ": " + whole(r.now.value) + " of operating cash flow" + (r.before ? ", " + whole(r.before.value) + " a year earlier" : ""));
      if (r.before) h("span", null, track, "was").style.left = r.before.value / max * 100 + "%";
      h("strong", whole(r.now.value), val);
      if (r.before) h("span", " from " + whole(r.before.value), val);
      bindTip(bar, function () {
        var q = r.c.capex_ratio.quarters.filter(function (x) { return x.end === r.now.end; })[0];
        var out = [{ value: fmt.pct(r.now.value), label: "calculated, four quarters to " + fmt.date(r.now.end) },
                   { value: bn(r.now.capex), label: "capital expenditure" },
                   { value: bn(r.now.operating_cash_flow), label: "operating cash flow" }];
        if (r.before) out.push({ value: fmt.pct(r.before.value), label: "a year earlier" });
        if (q) out.push({ value: fmt.pct(q.value), label: "latest quarter alone" });
        return out;
      }, r.c.company);
    });
    var foot = h("div", null, node, "ratio");
    h("span", null, foot);
    var axis = h("div", null, foot, "axis");
    h("span", "100%", axis).style.left = 100 / max + "%";
    var ends = rows.filter(function (r) { return r.now; }).map(function (r) { return r.now.end; }).sort();
    h("p", "The orange mark is a year earlier; the dashed line is 100%. Four quarters to " + fmt.date(ends[0]) +
      (ends[ends.length - 1] !== ends[0] ? " (" + rows.filter(function (r) { return r.now && r.now.end !== ends[0]; }).map(function (r) { return r.c.company + ": " + fmt.date(r.now.end); }).join(", ") + ")" : "") + ".", node, "note");
  }

  /* ---------- SEC small multiples ---------- */
  function secChart(data) {
    var node = document.getElementById("sec-chart");
    node.textContent = "";
    var maxV = 0;
    data.sec.forEach(function (c) { c.capex.quarters.forEach(function (q) { maxV = Math.max(maxV, q.value); }); });
    data.sec.slice().sort(function (a, b) {
      var last = function (c) { var q = c.capex.quarters; return q.length ? q[q.length - 1].value : 0; };
      return last(b) - last(a);
    }).forEach(function (c) {
      var box = h("div", null, node, "mini"), qs = c.capex.quarters;
      var W = 240, full = 280, mt = 30, H = Math.max.apply(null, qs.map(function (q) { return q.value; }).concat([0])) / maxV * (full - mt) + mt, slot = W / (qs.length || 1), bw = slot - 5;
      var svg = el("svg", { viewBox: "0 0 " + W + " " + H, role: "group", "aria-label": c.company + " quarterly capital expenditure" }, box);
      qs.forEach(function (q, i) {
        var hgt = Math.max(2, q.value / maxV * (full - mt)), calc = q.method === "calculated";
        var p = el("rect", { x: i * slot + 1, y: H - hgt, width: bw, height: hgt, "class": "col" + (calc ? " calc" : ""), tabindex: "0", role: "img",
          "aria-label": "Quarter ending " + fmt.date(q.end) + ": $" + (q.value / 1e9).toFixed(1) + "B, " + q.method }, svg);
        bindTip(p, function () {
          return [{ value: "$" + (q.value / 1e9).toFixed(1) + "B", label: "quarter ending " + fmt.date(q.end) },
                  { value: calc ? "Calculated" : "Reported", label: q.form + (q.filed ? " filed " + fmt.date(q.filed) : "") }];
        }, c.company + " capital expenditure");
      });
      h("h3", c.company, box);
      h("p", c.role, box);
      if (qs.length) {
        var last = qs[qs.length - 1];
        el("text", { x: W - 4, y: H - last.value / maxV * (full - mt) - 9, "text-anchor": "end" }, svg).textContent = "$" + (last.value / 1e9).toFixed(1) + "B";
        h("p", monthYear(qs[0].end) + " to " + monthYear(last.end), box);
      }
    });
    var cs = caption("sec");
    document.getElementById("sec-src").textContent = cs ? cs + "." : "";

    var tbl = document.getElementById("sec-table");
    tbl.textContent = "";
    var hr = h("tr", null, h("thead", null, tbl));
    ["Company", "Quarter ending", "Revenue", "Capex", "Capex method", "Operating cash flow", "Cash flow method", "Capex share of cash flow (calculated)", "Four-quarter share (calculated)", "SEC tag (capex)"].forEach(function (c) { h("th", c, hr); });
    var tb = h("tbody", null, tbl);
    data.sec.forEach(function (c) {
      var byEnd = function (qs) { var m = {}; (qs || []).forEach(function (q) { m[q.end] = q; }); return m; };
      var ratio = c.capex_ratio || {}, cash = byEnd((c.operating_cash_flow || {}).quarters), one = byEnd(ratio.quarters), four = byEnd(ratio.trailing_4q);
      var rev = {};
      c.revenue.quarters.forEach(function (q) { rev[q.end] = q; });
      c.capex.quarters.slice().reverse().forEach(function (q) {
        var tr = h("tr", null, tb);
        h("td", c.company, tr);
        h("td", fmt.date(q.end), tr);
        h("td", rev[q.end] ? "$" + (rev[q.end].value / 1e9).toFixed(1) + "B" : "–", tr);
        h("td", "$" + (q.value / 1e9).toFixed(1) + "B", tr);
        h("td", q.method, tr);
        var o = cash[q.end];
        h("td", o ? "$" + (o.value / 1e9).toFixed(1) + "B" : "–", tr);
        h("td", o ? o.method : "–", tr);
        h("td", fmt.pct((one[q.end] || {}).value), tr);
        h("td", fmt.pct((four[q.end] || {}).value), tr);
        h("td", c.capex.tag || "–", tr);
      });
    });
  }

  /* ---------- sources, status, meta ---------- */
  var SOURCE_NAMES = {
    epoch_benchmarks: "Capabilities index, APEX-Agents, FrontierMath",
    arena: "Arena rating",
    epoch_models: "Notable releases",
    epoch_companies: "Valuation, revenue, equity raised",
    epoch_compute: "AI compute in use",
    epoch_hiring: "Open job postings",
    prices: "API prices, maximum input",
    downloads: "SDK downloads",
    huggingface: "Open-weight downloads",
    openrouter: "Share of OpenRouter tokens",
    ramp: "Businesses paying each lab",
    sec: "Capital expenditure, share of operating cash flow"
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
    tiles(data);
    scorecard(data);
    eciChart(data);
    strips(data);
    ratioChart(data);
    secChart(data);
    sources(data);
    document.getElementById("foot").textContent =
      "Data credits: Epoch AI (CC BY 4.0), including APEX-Agents scores by Mercor; Arena (CC BY 4.0); LiteLLM (MIT); U.S. SEC EDGAR; pypistats.org; npm, Inc.; Hugging Face; OpenRouter (openrouter.ai, CC BY 4.0); Ramp AI Index (ramp.com, © Ramp Business Corporation). " +
      "Typeface: Archivo (SIL Open Font License). Changes made to the source data: the best value per lab is selected, and download totals, token shares, release counts, open-posting totals, single-quarter SEC values and capital expenditure as a share of operating cash flow are calculated. " +
      "Company figures from Epoch are compiled from media reports and are not audited.";
  }

  function strips(data) {
    var key = document.getElementById("key");
    key.textContent = "";
    byCapability(data.labs).forEach(function (l) {
      var li = h("li", null, key), d = h("span", ABBR[l.id] || l.name.slice(0, 2), li, "dot");
      d.style.background = color(l.id);
      d.setAttribute("aria-hidden", "true");
      h("span", short(l), li);
    });
    var L = data.labs;
    stripChart("bar-arena", L, function (l) { return l.arena; }, {
      title: "Arena rating",
      label: function (v) { return String(Math.round(v.value)); },
      tip: function (l, v) { return [{ value: Math.round(v.value) + " (rank " + v.rank + ")", label: l.name, color: color(l.id) }, { value: v.model, label: "published " + fmt.date(v.date) }]; },
      missingText: "not yet fetched", source: "arena"
    });
    var pctTip = function (l, v) { return [{ value: fmt.pct(v.value), label: l.name, color: color(l.id) }, { value: v.model, label: "released " + fmt.date(v.date) }]; };
    stripChart("bar-apex", L, function (l) { return l.apex_agents; }, { title: "APEX-Agents, tasks passed", label: function (v) { return fmt.pct(v.value); }, missingText: "not yet fetched", source: "epoch_benchmarks",
      tip: function (l, v) { var rows = pctTip(l, v); if (v.stderr) rows.splice(1, 0, { value: "± " + (v.stderr * 100).toFixed(1), label: "points, standard error" }); return rows; } });
    stripChart("bar-fm", L, function (l) { return l.frontiermath; }, { title: "FrontierMath", label: function (v) { return fmt.pct(v.value); }, tip: pctTip, source: "epoch_benchmarks" });
    stripChart("bar-context", L, function (l) { return l.context; }, {
      title: "Maximum input tokens", label: function (v) { return fmt.tok(v.value); }, source: "prices",
      tip: function (l, v) { return [{ value: v.value.toLocaleString("en-US"), label: l.name, color: color(l.id) }, { value: "", label: v.model }]; }
    });
    var finTip = function (l, v) { return [{ value: fmt.usd(v.value), label: l.name, color: color(l.id) }, { value: fmt.date(v.date), label: [v.kind, v.type, v.confidence ? "confidence: " + v.confidence.toLowerCase() : ""].filter(Boolean).join(", ") }]; };
    stripChart("bar-val", L, function (l) { return l.valuation; }, { title: "Valuation", hideMissing: true, dated: true, tip: finTip, source: "epoch_companies",
      label: function (v) { return fmt.usd(v.value) + (v.kind === "IPO" ? " (IPO)" : ""); } });
    stripChart("bar-rev", L, function (l) { return l.revenue; }, { title: "Annualized revenue", hideMissing: true, dated: true, label: function (v) { return fmt.usd(v.value); }, tip: finTip, source: "epoch_companies" });
    stripChart("bar-fund", L, function (l) { return l.funding; }, { title: "Equity raised", hideMissing: true, label: function (v) { return fmt.usd(v.value); }, source: "epoch_companies",
      tip: function (l, v) {
        var rows = [{ value: fmt.usd(v.value), label: l.name, color: color(l.id) }];
        if (v.ipo && v.ipo.proceeds) rows.push({ value: fmt.usd(v.ipo.proceeds), label: "of that, raised at IPO" });
        return rows;
      } });
    stripChart("bar-price", L, function (l) { return l.price ? { value: l.price.output, p: l.price } : null; }, {
      title: "Output price per million tokens", label: function (v) { return fmt.price(v.value); }, source: "prices",
      tip: function (l, v) { return [{ value: fmt.price(v.p.output) + " out", label: l.name, color: color(l.id) }, { value: fmt.price(v.p.input) + " in", label: v.p.key }]; }
    });
    var computeDate = (data.sources.epoch_compute || {}).as_of;
    if (computeDate) document.getElementById("h-compute").textContent = "AI compute in use, end of " + computeDate.slice(0, 4);
    stripChart("bar-compute", L, function (l) { return l.compute; }, {
      title: "AI compute in use (H100 equivalents, estimate)", label: function (v) { return fmt.mil(v.value); }, range: function (v) { return v.range; },
      missingText: data.sources.epoch_compute ? "no estimate" : "not yet fetched", source: "epoch_compute",
      tip: function (l, v) {
        var rows = [{ value: fmt.mil(v.value), label: v.entity + ", median estimate", color: color(l.id) },
                    { value: fmt.mil(v.range[0]) + "–" + fmt.mil(v.range[1]), label: "90% range" }];
        if (v.previous != null) rows.push({ value: fmt.mil(v.previous), label: "end of " + v.previous_date.slice(0, 4) });
        return rows;
      }
    });
    stripChart("bar-hiring", L, function (l) { return l.open_roles; }, {
      title: "Open job postings", hideMissing: true, label: function (v) { return v.value.toLocaleString("en-US"); }, source: "epoch_hiring",
      tip: function (l, v) {
        return [{ value: v.value.toLocaleString("en-US"), label: l.name + ", " + fmt.date(v.date), color: color(l.id) }].concat(
          Object.keys(v.categories).filter(function (c) { return v.categories[c]; }).map(function (c) { return { value: String(v.categories[c]), label: c }; }));
      }
    });
    stripChart("bar-sdk", L, function (l) { return l.sdk_week; }, {
      title: "SDK downloads", label: function (v) { return fmt.num(v.value); }, missingText: "no official SDK", source: "downloads",
      tip: function (l, v) {
        var rows = [{ value: fmt.num(v.value), label: l.name + ", total", color: color(l.id) }];
        Object.keys(v.pypi || {}).forEach(function (p) { rows.push({ value: fmt.num(v.pypi[p]), label: "PyPI " + p }); });
        Object.keys(v.npm || {}).forEach(function (p) { rows.push({ value: fmt.num(v.npm[p]), label: "npm " + p }); });
        return rows;
      }
    });
    stripChart("bar-hf", L, function (l) { return l.hf_30d; }, {
      title: "Open-weight downloads", label: function (v) { return fmt.num(v.value); }, missingText: "no open-weight models", source: "huggingface",
      tip: function (l, v) { return [{ value: fmt.num(v.value), label: l.name + " (" + v.models + " models)", color: color(l.id) }, { value: v.top ? fmt.num(v.top.downloads) : "–", label: v.top ? "top: " + v.top.id : "" }]; }
    });
    stripChart("bar-rel", L, function (l) { return l.releases_12m; }, {
      title: "Notable releases", label: function (v) { return String(v.value); }, source: "epoch_models",
      tip: function (l, v) { return [{ value: String(v.value), label: l.name, color: color(l.id) }, { value: "", label: (v.models || []).slice(0, 6).join(", ") + ((v.models || []).length > 6 ? ", …" : "") }]; }
    });
    stripChart("bar-ramp", L, function (l) { return l.paying_businesses; }, {
      title: "Businesses on Ramp paying each lab", label: function (v) { return fmt.pct(v.value); }, source: "ramp",
      missingText: data.sources.ramp ? "not reported by Ramp" : "not yet fetched",
      tip: function (l, v) {
        var rows = [{ value: fmt.pct(v.value), label: l.name + ", " + monthYear(v.date), color: color(l.id) }];
        if (v.previous != null) rows.push({ value: fmt.pct(v.previous), label: monthYear(v.previous_date) });
        if (v.year_ago != null) rows.push({ value: fmt.pct(v.year_ago), label: "a year earlier" });
        return rows;
      }
    });
    stripChart("bar-tokens", L, function (l) { return l.token_share; }, {
      title: "Share of OpenRouter tokens (calculated)", label: function (v) { return fmt.pct(v.value); }, missingText: data.sources.openrouter ? "not in daily top 50" : "not yet fetched", source: "openrouter",
      tip: function (l, v) { return [{ value: fmt.pct(v.value), label: l.name + ", " + fmt.num(v.tokens) + " tokens", color: color(l.id) },
                                     { value: v.days + " of " + v.window, label: "days in the daily top 50" },
                                     { value: "", label: "top: " + v.top.id }]; }
    });
  }

  fetch("data/kpis.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(function (data) {
      render(data);
      // dots are laid out in pixels, so lay them out again when the width changes
      var w = window.innerWidth, timer;
      window.addEventListener("resize", function () {
        if (window.innerWidth === w) return;
        w = window.innerWidth;
        clearTimeout(timer);
        timer = setTimeout(function () { eciChart(data); strips(data); }, 120);
      });
    })
    .catch(function (e) {
      var row = document.getElementById("status");
      row.textContent = "";
      h("span", "Could not load data: " + e.message, row, "chip");
    });
})();
