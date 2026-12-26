/* AI Lab Monitor: renders docs/data/kpis.json as views chosen by the address hash. Plain SVG, no dependencies. */
(function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg", DAY = 864e5, Z90 = 1.645;
  var SHORT = { google: "Google", mistral: "Mistral", alibaba: "Alibaba" };
  var D, BEATS, labs, byId = {}, frontier = [], view = document.getElementById("view"), tip = document.getElementById("tip");

  /* ===== settings: change these to swap benchmarks or the order of anything ===== */
  // the capability score behind the tiles, the Capability view and the lab pages is Epoch's index;
  // everything else on the site is a row in MEASURES, and these lists only name rows
  var TILE_ROWS = ["behind", "revenue", "business", "price"];
  var DEFAULT_MEASURE = "eci";
  var SCORES = ["eci", "apex", "mirrorcode"];
  // the parent or main backer named on a lab's page; its figures come from the SEC data
  var PARENT = { google: "Alphabet", openai: "Microsoft", anthropic: "Amazon", meta: "Meta" };

  /* ---------- helpers ---------- */
  function el(t, a, p, txt) { var n = document.createElementNS(NS, t); for (var k in a) n.setAttribute(k, a[k]); if (txt != null) n.textContent = txt; if (p) p.appendChild(n); return n; }
  function h(t, txt, p, cls) { var n = document.createElement(t); if (txt != null) n.textContent = txt; if (cls) n.className = cls; if (p) p.appendChild(n); return n; }
  function link(txt, href, p, cls) { var a = h("a", txt, p, cls); a.href = href; return a; }
  function short(l) { return SHORT[l.id] || l.name; }
  function fill(id) { return "var(--t-" + id + ")"; }
  function ink(id) { return "var(--s-" + id + ")"; }
  function T(d) { return Date.parse(d.length > 10 ? d : d + "T00:00:00Z"); }
  function day(d, o) { return new Date(T(d)).toLocaleDateString("en-US", Object.assign({ timeZone: "UTC" }, o)); }
  function date(d) { return d ? day(d, { month: "short", day: "numeric", year: "numeric" }) : "–"; }
  function monthYear(d) { return day(d, { month: "short", year: "numeric" }); }
  function old(d) { return d && (T(D.generated_at) - T(d)) / DAY > 183; }
  function list(a) { return a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; }
  var cf = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
  var num = function (v) { return cf.format(v); };
  var usd = function (v) { return "$" + (v >= 1e12 ? (v / 1e12).toFixed(2).replace(/\.?0+$/, "") + "T" : cf.format(v)); };
  var pct = function (v) { return (v * 100).toFixed(1).replace(/^100\.0$/, "100") + "%"; };
  var price = function (v) { return "$" + v.toFixed(2).replace(/\.00$/, ""); };
  var one = function (v) { return v.toFixed(1); };
  var whole = function (v) { return String(Math.round(v)); };
  var months = function (v) { return v === 0 ? "0 mo" : v < 1 ? "<1 mo" : one(v) + " mo"; };
  function prob(p) { return p > 0.99 ? "more than 99%" : p < 0.01 ? "less than 1%" : Math.round(p * 100) + "%"; }
  // chance that lab a's best model is ahead of lab b's, calculated by the pipeline from Epoch's joint draws; null if missing
  function chance(a, b) { var c = BEATS && BEATS[a] && BEATS[a][b]; return c == null ? null : c; }
  function dot(p, id) { h("i", null, p).style.background = ink(id); }

  function showTip(e, title, rows) {
    if (busy) return;
    tip.textContent = ""; h("div", null, tip).appendChild(h("span", title));
    rows.forEach(function (r) { if (!r) return; var d = h("div", null, tip); if (r[0]) h("strong", r[0], d); h("span", r[1], d); });
    tip.hidden = false;
    var x = e.clientX, y = e.clientY;
    if (x == null) { var b = e.target.getBoundingClientRect(); x = b.right; y = b.top; }
    tip.style.left = Math.max(8, Math.min(x + 14, innerWidth - tip.offsetWidth - 8)) + "px";
    tip.style.top = Math.max(8, Math.min(y + 14, innerHeight - tip.offsetHeight - 8)) + "px";
  }
  function hideTip() { tip.hidden = true; }
  function hover(n, fn) {
    n.addEventListener("pointermove", fn); n.addEventListener("focus", fn); n.addEventListener("click", fn);
    n.addEventListener("pointerleave", hideTip); n.addEventListener("blur", hideTip);
  }
  addEventListener("scroll", hideTip, { passive: true });
  addEventListener("keydown", function (e) { if (e.key === "Escape") hideTip(); });

  /* ---------- measures ---------- */
  // get() returns {v, lo, hi, date, model, was, wasDate}; zero: amounts drawn as bars from zero
  // end of a 90% interval from a published standard error; none if the error is missing
  function margin(a, sign) { return a.stderr == null ? null : Math.max(0, Math.min(1, a.value + sign * Z90 * a.stderr)); }
  var MEASURES = [
    { id: "eci", interval: "90% credible interval", group: "Capability", name: "Epoch Capabilities Index", unit: "index points", fmt: one, src: "epoch_benchmarks", settled: function (a, b) { return chance(a, b) >= 0.95; },
      about: "Epoch's overall score, combining results from many benchmarks. Lines show its 90% credible interval. The index has no true zero, so the axis does not start at one.",
      get: function (l) { var e = l.eci; return e && { v: e.value, lo: e.ci[0], hi: e.ci[1], date: e.date, model: e.model, more: e.access === "Limited access" ? "limited access: not open to the public" : "" }; } },
    { id: "behind", interval: "90% credible interval", group: "Capability", name: "Time behind the frontier", unit: "months, calculated", fmt: months, zero: true, low: true, src: "epoch_benchmarks", settled: function (a, b) { return chance(a, b) >= 0.95; },
      about: "Calculated: how long ago any lab's model first matched this lab's best Epoch Capabilities Index score. Lines show the range of times implied by Epoch's 90% credible interval for this lab's score.",
      get: behind },
    { id: "apex", interval: "90% confidence interval", group: "Capability", name: "APEX-Agents", unit: "Pass@1: tasks passed on a single attempt", fmt: pct, max: 1, zero: true, src: "epoch_benchmarks",
      about: "Multi-step banking, consulting and law tasks. Mercor's scores, collected by Epoch and graded by a language model. Lines show an approximate 90% confidence interval, calculated by reading Mercor's published margins as 95% margins.",
      get: function (l) { var a = l.apex_agents; return a && { v: a.value, lo: margin(a, -1), hi: margin(a, 1), date: a.date, model: a.model }; } },
    { id: "mirrorcode", interval: "90% confidence interval", group: "Capability", name: "MirrorCode", unit: "solve rate: attempts that pass every test", fmt: pct, max: 1, zero: true, src: "epoch_benchmarks",
      about: "Rebuilds whole programs without seeing the source code; Epoch's own runs. Lines show an approximate 90% confidence interval, calculated from the published standard error.",
      get: function (l) { var a = l.mirrorcode; return a && { v: a.value, lo: margin(a, -1), hi: margin(a, 1), date: a.date, model: a.model }; } },
    { id: "releases", group: "Capability", name: "Notable releases, 12 months", unit: "models", fmt: whole, zero: true, src: "epoch_models",
      about: "Models that meet Epoch's notability criteria. A count of output, not of quality.", get: function (l) { return l.releases_12m && { v: l.releases_12m.value }; } },
    { id: "input", group: "Capability", name: "Flagship maximum input", unit: "tokens per request", fmt: function (v) { return v >= 1e6 ? (v / 1e6).toFixed(2) + "M" : Math.round(v / 1e3) + "K"; }, zero: true, src: "prices",
      about: "A specification, not a result: seven of eight labs sit near 1M.", get: function (l) { return l.context && { v: l.context.value, model: l.context.model.replace(/^.*\//, "") }; } },
    { id: "revenue", group: "Economics", name: "Annualized revenue", unit: "US$", fmt: usd, zero: true, log: true, src: "epoch_companies", none: "part of a larger company",
      about: "Latest reported figure, not audited. Dates and definitions differ between labs, so hover for each.",
      get: function (l) { var r = l.revenue; return r && { v: r.value, date: r.date, more: r.type, url: r.source_url }; } },
    { id: "valuation", group: "Economics", name: "Valuation", unit: "US$", fmt: usd, zero: true, log: true, src: "epoch_companies", none: "part of a larger company",
      about: "Post-money at the last closed round, or value at the IPO price for a listed lab. Rounds closed at different times.",
      get: function (l) { var r = l.valuation; return r && { v: r.value, date: r.date, more: r.kind, url: r.source_url }; } },
    { id: "funding", group: "Economics", name: "Equity raised", unit: "US$, total to date", fmt: usd, zero: true, log: true, src: "epoch_companies", none: "part of a larger company",
      about: "Total to date, including IPO proceeds.", get: function (l) { return l.funding && { v: l.funding.value }; } },
    { id: "price", group: "Economics", name: "Flagship output price", unit: "US$ per million tokens", fmt: price, zero: true, log: true, src: "prices",
      about: "List price of the lab's flagship model, which is not always its highest-scoring one. DeepSeek is at its peak rate; off-peak is half.",
      get: function (l) { return l.price && { v: l.price.output, model: l.price.key.replace(/^.*\//, ""), more: price(l.price.input) + " input" }; } },
    { id: "compute", group: "Economics", name: "AI compute in use", unit: "H100 equivalents, end of 2025", fmt: num, zero: true, src: "epoch_compute", none: "no estimate",
      about: "Epoch's estimates, not disclosures, in H100 equivalents: the number of Nvidia H100 chips that would do the same work. Lines show the 90% range; the upright tick is a year earlier.",
      get: function (l) { var c = l.compute; return c && { v: c.value, lo: c.range[0], hi: c.range[1], date: c.date, was: c.previous, wasDate: c.previous_date, est: true }; } },
    { id: "roles", group: "Economics", name: "Open job postings", unit: "postings, calculated", fmt: whole, zero: true, src: "epoch_hiring", none: "not tracked",
      about: "Epoch tracks two of the eight labs and publishes counts seven days late.", get: function (l) { return l.open_roles && { v: l.open_roles.value, date: l.open_roles.date }; } },
    { id: "business", group: "Use", name: "Business adoption rate", unit: "share of Ramp's U.S. business customers paying the lab", fmt: pct, zero: true, src: "ramp", none: "not reported by Ramp",
      about: "Ramp counts a business as an adopter if it paid the lab in the month. Ramp customers only; a business can pay several labs. The upright tick is a year earlier.",
      get: function (l) { var p = l.paying_businesses; return p && { v: p.value, date: p.date, was: p.year_ago, wasDate: (p.date.slice(0, 4) - 1) + p.date.slice(4) }; } },
    { id: "arena", interval: "confidence interval", group: "Use", name: "User preference (Arena)", unit: "rating", fmt: whole, src: "arena",
      about: "A rating from votes in blind head-to-head comparisons, adjusted for answer length and formatting (style control). Higher means preferred more often. Measures preference, not correctness. Lines show the published confidence interval.",
      get: function (l) { var a = l.arena; return a && { v: a.value, lo: a.ci[0], hi: a.ci[1], date: a.date, model: a.model }; } },
    { id: "tokens", group: "Use", name: "OpenRouter token share", unit: "share of tokens, 30 days, calculated", fmt: pct, zero: true, src: "openrouter", none: "not in the daily top 50",
      about: "One marketplace for access to AI models, not the whole market, and it includes free models. Shares are minimums: only each day's top 50 models are named.",
      get: function (l) { var t = l.token_share; return t && { v: t.value, more: "most used: " + t.top.id }; } },
    { id: "sdk", group: "Use", name: "SDK downloads", unit: "developer toolkit downloads, last 7 days", fmt: num, zero: true, log: true, src: "downloads", none: "no official SDK",
      about: "Official PyPI and npm packages. Automated builds count as downloads, so this is not a count of users.",
      get: function (l) { return l.sdk_week && { v: l.sdk_week.value }; } },
    { id: "hf", group: "Use", name: "Open-weight downloads", unit: "downloads of models anyone can run themselves, last 30 days", fmt: num, zero: true, log: true, src: "huggingface", none: "no open-weight models",
      about: "All models under the lab's Hugging Face organizations. Older research models make up much of some totals.",
      get: function (l) { var x = l.hf_30d; return x && { v: x.value, more: "most downloaded: " + x.top.id + ", " + num(x.top.downloads) }; } }
  ];
  var M = {}; MEASURES.forEach(function (m) { M[m.id] = m; });

  function firstAt(score) { for (var i = 0; i < frontier.length; i++) if (frontier[i].v >= score) return frontier[i].t; return null; }
  function behind(l) {
    var e = l.eci, now = T(D.generated_at);
    if (!e) return null;
    var ago = function (s) { var t = firstAt(s); return t == null ? 0 : (now - t) / DAY / 30.44; }, lead = e.value >= frontier[frontier.length - 1].v;
    var v = lead ? 0 : ago(e.value);
    return { v: v, text: lead ? "Leader" : null, lo: Math.min(v, ago(e.ci[1])), hi: Math.max(v, ago(e.ci[0])), date: e.date, model: e.model };
  }
  // is a's value above b's by more than their intervals allow? no intervals: any difference counts
  function above(m, a, b) {
    if (m.settled && BEATS) return m.settled(a.lab.id, b.lab.id) ? 1 : m.settled(b.lab.id, a.lab.id) ? -1 : 0;
    if (a.x.lo == null) return a.x.v > b.x.v ? 1 : a.x.v < b.x.v ? -1 : 0;
    var up = a.x.v > b.x.v, hi = up ? a : b, lo = up ? b : a;
    var gap = Math.hypot(hi.x.v - hi.x.lo, lo.x.hi - lo.x.v);
    return hi.x.v - lo.x.v > gap ? (up ? 1 : -1) : 0;
  }
  function rows(m) {
    return labs.map(function (l) { return { lab: l, x: m.get(l) }; }).filter(function (r) { return r.x && r.x.v != null; })
      .sort(function (a, b) { return (m.low ? a.x.v - b.x.v : b.x.v - a.x.v); });
  }
  // one plain rank by value; exact ties share it. Near-ties, which the measure cannot separate, are named beside it
  function ordinal(n) { var t = n % 100; return n + (t > 10 && t < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"); }
  function rank(m, l) {
    var rs = rows(m), me = rs.filter(function (r) { return r.lab === l; })[0];
    if (!me) return null;
    var names = function (f) { return list(rs.filter(function (r) { return r !== me && f(r); }).map(function (r) { return short(r.lab); })); };
    var better = rs.filter(function (r) { return m.low ? r.x.v < me.x.v : r.x.v > me.x.v; }).length;
    var tied = names(function (r) { return r.x.v === me.x.v; }), close = names(function (r) { return r.x.v !== me.x.v && above(m, r, me) === 0; });
    return { text: ordinal(better + 1) + " of " + rs.length, note: [tied && "tied with " + tied, close && "too close to call with " + close].filter(Boolean).join("; ") };
  }

  /* ---------- small pieces ---------- */
  function seg(p, label, opts, cur, on) {
    var s = h("div", null, p, "seg"); s.setAttribute("role", "group"); s.setAttribute("aria-label", label);
    opts.forEach(function (o) { var b = h("button", o[1], s); b.type = "button"; b.setAttribute("aria-pressed", String(o[0] === cur)); b.onclick = function () { on(o[0]); }; });
  }
  function source(key) { var s = D.sources[key]; return s ? "Source: " + s.credit + ", " + (s.as_of ? "as of " + date(s.as_of) : "fetched " + date(s.fetched_at)) + "." : ""; }
  function niceTicks(lo, hi, n) {
    var raw = (hi - lo) / n, p = Math.pow(10, Math.floor(Math.log10(raw))), s = [1, 2, 2.5, 5, 10].map(function (k) { return k * p; }).filter(function (k) { return k >= raw; })[0], out = [];
    for (var v = Math.ceil(lo / s - 1e-9) * s; v <= hi + s * 1e-6; v += s) out.push(+v.toPrecision(10));
    return out;
  }
  function logTicks(lo, hi) {
    var out = []; for (var e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) out.push(Math.pow(10, e));
    if (out.length > 6) out = out.filter(function (_, i) { return i % 2 === 0; });
    return out;
  }
  function zoomTicks(lo, hi, useLog) {
    if (!useLog) return niceTicks(lo, hi, 5).filter(function (v) { return v <= hi; });
    var a = Math.pow(10, lo), b = Math.pow(10, hi), out = [], inside = function (v) { return v >= a * 0.9999 && v <= b * 1.0001; };
    for (var e = Math.floor(lo); e <= hi; e++) [1, 2, 5].forEach(function (k) { out.push(+(k * Math.pow(10, e)).toPrecision(6)); });
    out = out.filter(inside);
    if (out.length > 7) return logTicks(a, b).filter(inside);
    return out.length > 2 ? out : niceTicks(a, b, 5).filter(inside);
  }
  // zoom is the range to show, in axis units (log10 on a log scale); without it the axis covers every value
  function scale(m, xs, useLog, a, b, zoom) {
    var lo = Infinity, hi = -Infinity;
    xs.forEach(function (x) { [x.v, x.lo, x.hi, useLog ? null : x.was].forEach(function (v) { if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }); });
    var f = function (v) { return v; }, ticks;
    if (useLog) { f = Math.log10; ticks = logTicks(lo, hi); lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]); }
    else {
      if (m.zero) lo = 0; if (m.max) hi = m.max;
      if (hi === lo) hi = lo + 1;
      ticks = niceTicks(lo, hi, 5); var st = ticks[1] - ticks[0];
      if (!m.zero && ticks[0] > lo) ticks.unshift(+(ticks[0] - st).toPrecision(10));
      if (ticks[ticks.length - 1] < hi - 1e-9) ticks.push(+(ticks[ticks.length - 1] + st).toPrecision(10));
      lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);
    }
    var full = [f(lo), f(hi)], cur = zoom || full;
    if (zoom) { ticks = zoomTicks(cur[0], cur[1], useLog); if (m.fmt === whole) ticks = ticks.filter(function (t) { return t % 1 === 0; }); }
    var s = function (v) { return a + (f(v) - cur[0]) / (cur[1] - cur[0]) * (b - a); }, tol = (cur[1] - cur[0]) * 1e-6;
    s.ticks = ticks; s.has = function (v) { return f(v) >= cur[0] - tol && f(v) <= cur[1] + tol; };
    s.clamp = function (v) { return Math.max(Math.min(a, b), Math.min(Math.max(a, b), s(v))); };
    s.axis = { full: full, cur: cur, a: a, b: b, min: m.fmt === whole ? 3 : 0 };
    return s;
  }
  var ticksf = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 3 });
  function tickText(m, v) {
    if (m.fmt === pct) return +(v * 100).toFixed(2) + "%";
    if (m.fmt === usd || m.fmt === price) return "$" + (v >= 1000 ? ticksf.format(v) : +v.toFixed(3));
    if (m.fmt === num || m.id === "input") return ticksf.format(v);
    return String(+v.toFixed(3));
  }
  // what to print for a value: the top lab reads "Leader" where the others show months behind
  function show(m, x) { return x.text || m.fmt(x.v); }
  /* ---------- zooming, shared by every chart ----------
     draw(view) redraws the chart into box and returns {svg, x, y}, where each axis is {full, cur, a, b}: the whole range,
     the range shown, and the pixels it spans. view is null, or {x: [lo, hi], y: [lo, hi] or null}.
     opts.y: "both" zooms the two axes together, "box" zooms y only when a box is dragged, none leaves y alone.
     opts.end: the buttons zoom toward the right edge (the latest date) instead of the point nearest the middle. */
  var views = {}, busy = false, touch = matchMedia("(pointer: coarse)").matches;
  function zoomChart(box, key, opts, draw) {
    var bar = h("div", null, null, "zoom"), hint = h("p", null, bar, "hint"), tools = h("div", null, bar, "tools"), g = null, at = {}, start = null, quiet = false, buttons = [];
    box.parentNode.insertBefore(bar, box); box.classList.add("zoomable");
    tools.setAttribute("role", "group"); tools.setAttribute("aria-label", "Zoom " + opts.name);
    var width = function (r) { return r[1] - r[0]; };
    var value = function (ax, px, r) { r = r || ax.cur; return r[0] + (px - ax.a) / (ax.b - ax.a) * width(r); };
    // keep a range inside the axis and no narrower than 1/60 of it; null means all of it
    function fit(ax, lo, hi) {
      var all = width(ax.full), w = Math.max(hi - lo, all / 60, Math.min(ax.min || 0, all)), mid = (lo + hi) / 2;
      if (w >= all * 0.999) return null;
      lo = Math.max(ax.full[0], Math.min(ax.full[1] - w, mid - w / 2)); return [lo, lo + w];
    }
    function set(x, y) {
      if (opts.y === "both" && (x || y)) { x = x || g.x.full; y = y || g.y.full; }
      if (x || y) views[key] = { x: x || g.x.full, y: y || null }; else delete views[key];
      hideTip(); render();
    }
    var ys = function () { return opts.y === "both" || (views[key] && views[key].y); };
    function zoom(k, px, py) {
      var one = function (ax, p) { var v = value(ax, p), c = ax.cur; return fit(ax, v - (v - c[0]) / k, v + (c[1] - v) / k); };
      set(one(g.x, px), ys() ? one(g.y, py) : null);
    }
    function move(fx, fy) {
      if (!views[key]) return; var one = function (ax, f) { var d = f * width(ax.cur); return fit(ax, ax.cur[0] + d, ax.cur[1] + d); };
      set(one(g.x, fx), ys() ? one(g.y, fy) : null);
    }
    function step(k) {
      var mx = (g.x.a + g.x.b) / 2, my = g.y ? (g.y.a + g.y.b) / 2 : 0, p = [mx, my];
      if (opts.end) p = [g.x.b, my];
      else if (g.pts && g.pts.length) p = g.pts.slice().sort(function (a, b) { return Math.hypot(a[0] - mx, a[1] - my) - Math.hypot(b[0] - mx, b[1] - my); })[0];
      zoom(k, p[0], p[1]);
    }
    function button(txt, label, fn, always) {
      var b = h("button", txt, tools); b.type = "button"; b.title = label; if (txt.length < 2) b.setAttribute("aria-label", label);
      b.onclick = function () { if (b.getAttribute("aria-disabled") !== "true") fn(); }; buttons.push([b, always]);
    }
    button("+", "Zoom in", function () { step(1.6); }, true); button("−", "Zoom out", function () { step(1 / 1.6); });
    button("←", "Move left", function () { move(-0.25, 0); }); button("→", "Move right", function () { move(0.25, 0); });
    if (opts.y === "both") { button("↑", "Move up", function () { move(0, 0.25); }); button("↓", "Move down", function () { move(0, -0.25); }); }
    button("Reset", "Show the whole chart", function () { set(null, null); });
    function render() {
      g = draw(views[key] || null); bar.hidden = !g; if (!g) return;
      var on = !!views[key]; box.classList.toggle("zoomed", on);
      buttons.forEach(function (b) { b[0].setAttribute("aria-disabled", String(!b[1] && !on)); });
      hint.textContent = on ? (touch ? "Swipe sideways to move." : "Drag to move. Double-click to reset.") + (g.note ? " " + g.note : "")
        : touch ? "Pinch or press + to zoom. Tap for details." : "Drag across the chart to zoom in. Hover for details.";
    }
    var spot = function (e) { var b = g.svg.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
    function begin() { var ids = Object.keys(at), v = views[key]; start = { p: ids.map(function (i) { return at[i]; }), x: g.x.cur, y: g.y && g.y.cur, on: !!v, ys: ys() }; }
    function grab() { busy = quiet = true; hideTip(); Object.keys(at).forEach(function (i) { try { box.setPointerCapture(+i); } catch (err) { /* already released */ } }); }
    function end(e) {
      if (!at[e.pointerId]) return; var s = start, p = at[e.pointerId]; delete at[e.pointerId];
      if (s && s.band && e.type === "pointerup") {
        var b = s.band; s.rect.remove();
        if (b.x1 - b.x0 > 8 && (opts.y !== "both" || b.y1 - b.y0 > 8)) set(fit(g.x, value(g.x, b.x0), value(g.x, b.x1)), b.tall ? fit(g.y, value(g.y, b.y1), value(g.y, b.y0)) : null);
      } else if (s && s.rect) s.rect.remove();
      if (Object.keys(at).length) begin(); else { start = null; busy = false; setTimeout(function () { quiet = false; }, 0); }
    }
    box.addEventListener("pointerdown", function (e) {
      if (!g || e.button || !g.svg.contains(e.target)) return;
      if (e.isPrimary) at = {};
      at[e.pointerId] = spot(e); begin(); if (start.p.length === 2) grab();
    });
    box.addEventListener("pointermove", function (e) {
      if (!at[e.pointerId] || !start) return;
      if (e.pointerType === "mouse" && !e.buttons) { end(e); return; }
      var p = at[e.pointerId] = spot(e), s = start, all = Object.keys(at).map(function (i) { return at[i]; });
      if (all.length === 2) {
        var far = function (q) { return Math.max(20, Math.hypot(q[0].x - q[1].x, q[0].y - q[1].y)); }, mid = function (q, k) { return (q[0][k] + q[1][k]) / 2; }, k = far(all) / far(s.p);
        var pinch = function (ax, r, d) { var v = value(ax, mid(s.p, d), r), w = width(r) / k, lo = v - (mid(all, d) - ax.a) / (ax.b - ax.a) * w; return fit(ax, lo, lo + w); };
        set(pinch(g.x, s.x, "x"), s.ys ? pinch(g.y, s.y, "y") : null); return;
      }
      if (all.length !== 1 || (!s.on && e.pointerType === "touch")) return;
      var o = s.p[0], dx = p.x - o.x, dy = p.y - o.y;
      if (!s.moved) { if (Math.hypot(dx, dy) < 6) return; s.moved = true; grab(); }
      if (s.on) {
        var pan = function (ax, r, d) { var by = d / (ax.b - ax.a) * width(r); return fit(ax, r[0] - by, r[1] - by); };
        set(pan(g.x, s.x, dx), s.ys ? pan(g.y, s.y, dy) : null); return;
      }
      var inX = function (v) { return Math.max(g.x.a, Math.min(g.x.b, v)); }, top = g.y ? g.y.b : 0, foot = g.y ? g.y.a : g.bottom, inY = function (v) { return Math.max(top, Math.min(foot, v)); };
      var tall = opts.y === "both" || (opts.y === "box" && Math.abs(dy) > 40);
      s.band = { x0: inX(Math.min(o.x, p.x)), x1: inX(Math.max(o.x, p.x)), y0: tall ? inY(Math.min(o.y, p.y)) : top, y1: tall ? inY(Math.max(o.y, p.y)) : foot, tall: tall };
      s.rect = s.rect || el("rect", { "class": "band" }, g.svg);
      var b = s.band, r = { x: b.x0, y: b.y0, width: b.x1 - b.x0, height: b.y1 - b.y0 }; for (var a in r) s.rect.setAttribute(a, r[a]);
    });
    box.addEventListener("pointerup", end); box.addEventListener("pointercancel", end);
    box.addEventListener("click", function (e) { if (quiet) { e.preventDefault(); e.stopPropagation(); } }, true);
    box.addEventListener("dragstart", function (e) { e.preventDefault(); });
    box.addEventListener("dblclick", function () { if (views[key]) set(null, null); });
    // a plain scroll always scrolls the page; only Ctrl or Cmd with the wheel (or a trackpad pinch) zooms
    box.addEventListener("wheel", function (e) {
      if (!g) return; var p = spot(e);
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(Math.exp(-Math.max(-40, Math.min(40, e.deltaY)) * 0.01), p.x, p.y); }
      else if (views[key] && Math.abs(e.deltaX) > Math.abs(e.deltaY)) { e.preventDefault(); move(e.deltaX / (g.x.b - g.x.a), 0); }
    }, { passive: false });
    chart(render);
  }
  // buttons that show or hide each lab (or company); the last one showing cannot be hidden
  function toggles(p, label, items, on, change) {
    var row = h("div", null, p, "pick"), bs = []; row.setAttribute("role", "group"); row.setAttribute("aria-label", label);
    var sync = function () { bs.forEach(function (b, i) { b.setAttribute("aria-pressed", String(on(items[i].id))); }); all.setAttribute("aria-disabled", String(items.every(function (i) { return on(i.id); }))); };
    items.forEach(function (it) {
      var b = h("button", null, row); b.type = "button"; h("i", null, b).style.background = it.color; h("span", it.name, b); bs.push(b);
      b.onclick = function () { var shown = items.filter(function (i) { return on(i.id); }); if (on(it.id) && shown.length < 2) return; change(it.id, !on(it.id)); sync(); redraw(); };
    });
    var all = h("button", "Show all", row, "all"); all.type = "button"; all.onclick = function () { items.forEach(function (i) { if (!on(i.id)) change(i.id, true); }); sync(); redraw(); };
    sync();
  }
  // end-of-line labels: at least 19px apart, inside the plot
  function spread(ends, top, bottom) {
    ends.sort(function (a, b) { return a.at - b.at; }); var y = top - 19;
    ends.forEach(function (e) { e.y = y = Math.max(e.at, y + 19); });
    for (var i = ends.length - 1, m = bottom; i >= 0 && ends[i].y > m; i--) { ends[i].y = m; m -= 19; }
    return ends;
  }
  function tipRows(m, x) {
    return [[show(m, x), x.model || (x.est ? "median estimate" : "")], x.lo != null && [m.fmt(x.lo) + " to " + m.fmt(x.hi), x.est ? "90% range" : m.interval || "interval"],
      x.was != null && [m.fmt(x.was), monthYear(x.wasDate)], x.more && ["", x.more], x.date && ["", date(x.date)]];
  }

  /* ---------- chart: one measure, labs in order, on a labeled axis ---------- */
  function barChart(box, m, useLog, hold, zoom, skip) {
    box.textContent = "";
    var rs = rows(m).filter(function (r) { return !skip || !skip[r.lab.id]; });
    if (!rs.length) { h("p", D.sources[m.src] ? "No data for any lab." : "Not yet fetched.", box); return null; }
    var W = box.clientWidth || 700, narrow = W < 480, ml = narrow ? 82 : 100, mr = narrow ? 62 : 84, rh = hold || 44, H = rs.length * rh + 34;
    var x = scale(m, rs.map(function (r) { return r.x; }), useLog, ml, W - mr, zoom);
    // a bar's length means its value only if the axis starts at zero, so zooming past zero switches to dots
    var bars = m.zero && !useLog && !rs.some(function (r) { return r.x.lo != null; }) && x.axis.cur[0] <= 0;
    var svg = el("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "group", "aria-label": m.name + " by lab" }, box), base = rs.length * rh;
    var tk = x.ticks; if (narrow && tk.length > 5) tk = tk.filter(function (_, i) { return i % 2 === 0; });
    tk.forEach(function (t) {
      el("line", { x1: x(t), x2: x(t), y1: 0, y2: base, "class": t === 0 ? "ax" : "gl" }, svg);
      el("text", { x: x(t), y: base + 19, "text-anchor": "middle", "class": "tick" }, svg, tickText(m, t));
    });
    rs.forEach(function (r, i) {
      var y = i * rh + rh / 2, c = ink(r.lab.id), q = r.x, stale = old(q.date) && m.src !== "epoch_benchmarks" && !q.est;
      var g = el("g", { tabindex: 0, role: "img", "aria-label": r.lab.name + ": " + show(m, q) + (q.lo != null ? ", " + m.fmt(q.lo) + " to " + m.fmt(q.hi) : "") }, svg);
      var a = el("a", { href: "#lab-" + r.lab.id }, svg);
      el("text", { x: 0, y: y + 5, "class": "lab" }, a, short(r.lab));
      if (bars) el("rect", { x: x(0), y: y - 9, width: Math.max(1.5, x.clamp(q.v) - x(0)), height: 18, fill: c, opacity: stale ? 0.45 : 1 }, g);
      if (q.was != null && !(useLog && q.was <= 0) && x.has(q.was)) el("line", { x1: x(q.was), x2: x(q.was), y1: y - 13, y2: y + 13, stroke: "var(--ink)", "stroke-width": 3, opacity: useLog ? 0 : 1 }, g);
      if (!bars) {
        if (q.lo != null && x.clamp(q.lo) < x.clamp(q.hi)) el("line", { x1: x.clamp(q.lo), x2: x.clamp(q.hi), y1: y, y2: y, stroke: c, "stroke-width": 4, opacity: 0.45 }, g);
        if (x.has(q.v)) el("circle", { cx: x(q.v), cy: y, r: 7, fill: stale ? "var(--bg)" : c, stroke: c, "stroke-width": 2.5 }, g);
      }
      if (!x.has(q.v)) { var left = x(q.v) < ml; el("path", { d: left ? "M" + (ml + 9) + "," + (y - 6) + "l-8,6l8,6Z" : "M" + (W - mr - 9) + "," + (y - 6) + "l8,6l-8,6Z", fill: c, stroke: "var(--bg)" }, g); }
      el("text", { x: W, y: y + 5, "text-anchor": "end", "class": "lab b" }, svg, show(m, q));
      el("rect", { x: ml, y: y - rh / 2, width: W - ml, height: rh, "class": "hit" }, g);
      hover(g, function (e) { showTip(e, r.lab.name, tipRows(m, q)); });
    });
    return { svg: svg, x: x.axis, bottom: base, pts: rs.map(function (r, i) { return [x(r.x.v), i * rh + rh / 2]; }).filter(function (p) { return p[0] >= ml && p[0] <= W - mr; }), note: rs.some(function (r) { return !x.has(r.x.v); }) ? "Arrows point to values outside the view." : "" };
  }
  function finding(m) {
    var rs = rows(m), top = rs[0];
    if (rs.length < 2) return "";
    if (m.id === "eci" || m.id === "behind") {
      var b = rows(M.eci)[1], a = rows(M.eci)[0], p = chance(a.lab.id, b.lab.id);
      return short(a.lab) + " leads." + (p == null ? "" : " Given the uncertainty in the scores, the chance that it is ahead of " + short(b.lab) + " is " + prob(p) + ".");
    }
    if (top.x.lo != null) {
      var tied = rs.slice(1).filter(function (r) { return above(m, top, r) === 0; }).map(function (r) { return short(r.lab); });
      if (top.x.est) return short(top.lab) + " has the highest median estimate" + (tied.length ? ", but the ranges are too wide to rank it above " + list(tied) : "") + ".";
      return tied.length ? "The top score is " + short(top.lab) + "'s, but the measure does not clearly separate it from " + list(tied) + "." : short(top.lab) + " is clearly ahead on this measure.";
    }
    var stale = rs.filter(function (r) { return old(r.x.date) && !r.x.est; });
    var tops = rs.filter(function (r) { return r.x.v === top.x.v; }), next = rs[tops.length], names = list(tops.map(function (r) { return short(r.lab); }));
    var s = names + (tops.length > 1 ? " tie for highest at " : " is highest at ") + m.fmt(top.x.v) + (next ? "; " + short(next.lab) + " follows at " + m.fmt(next.x.v) : "") + ".";
    if (stale.length) s += " Faded: more than six months old (" + stale.map(function (r) { return short(r.lab) + ", " + monthYear(r.x.date); }).join("; ") + ").";
    return s;
  }

  /* ---------- chart: two measures ---------- */
  function scatter(box, mx, my, zoom, skip) {
    box.textContent = "";
    // price and maximum input belong to the flagship, so they are plotted against the flagship's own score, not the lab's best
    var flag = function (m, other) { return m.id === "eci" && (other.id === "price" || other.id === "input"); };
    var val = function (m, other, l) {
      if (!flag(m, other)) return m.get(l);
      var f = l.flagship_eci;
      return f && { v: f.value, lo: f.ci[0], hi: f.ci[1], model: f.model, date: f.date };
    };
    var ps = labs.map(function (l) { return { lab: l, x: val(mx, my, l), y: val(my, mx, l) }; }).filter(function (p) { return p.x && p.y; }), both = ps.length;
    ps = ps.filter(function (p) { return !skip || !skip[p.lab.id]; });
    if (both < 2 || !ps.length) { h("p", both < 2 ? "Fewer than two labs report both." : "Every lab that reports both is hidden.", box); return null; }
    var W = box.clientWidth || 700, H = Math.min(460, Math.max(340, W * 0.55)), ml = 58, mr = 24, mt = 26, mb = 46;
    var strip = function (o) { return { v: o.v, lo: o.lo, hi: o.hi }; };
    var x = scale(mx, ps.map(function (p) { return strip(p.x); }), mx.log, ml, W - mr, zoom && zoom.x), y = scale(my, ps.map(function (p) { return strip(p.y); }), my.log, H - mb, mt, zoom && zoom.y), count = ps.length;
    ps = ps.filter(function (p) { return x.has(p.x.v) && y.has(p.y.v); });
    var svg = el("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "group", "aria-label": my.name + " against " + mx.name }, box);
    var tx = x.ticks; if (W < 480 && tx.length > 5) tx = tx.filter(function (_, i) { return i % 2 === 0; });
    tx.forEach(function (t) { el("line", { x1: x(t), x2: x(t), y1: mt, y2: H - mb, "class": "gl" }, svg); el("text", { x: x(t), y: H - mb + 18, "text-anchor": "middle", "class": "tick" }, svg, tickText(mx, t)); });
    y.ticks.forEach(function (t) { el("line", { x1: ml, x2: W - mr, y1: y(t), y2: y(t), "class": "gl" }, svg); el("text", { x: ml - 8, y: y(t) + 5, "text-anchor": "end", "class": "tick" }, svg, tickText(my, t)); });
    el("text", { x: 0, y: 12, "class": "b" }, svg, my.name + ", " + my.unit + (my.log ? " (log scale)" : ""));
    el("text", { x: W - mr, y: H - 6, "text-anchor": "end", "class": "b" }, svg, mx.name + ", " + mx.unit + (mx.log ? " (log scale)" : ""));
    var placed = ps.map(function (p) { return [x(p.x.v) - 9, y(p.y.v) - 9, x(p.x.v) + 9, y(p.y.v) + 9]; });
    ps.forEach(function (p) {
      var cx = x(p.x.v), cy = y(p.y.v), c = ink(p.lab.id), g = el("g", { tabindex: 0, role: "img", "aria-label": p.lab.name + ": " + mx.fmt(p.x.v) + ", " + my.fmt(p.y.v) }, svg);
      if (p.x.lo != null) el("line", { x1: x.clamp(p.x.lo), x2: x.clamp(p.x.hi), y1: cy, y2: cy, stroke: c, "stroke-width": 2, opacity: 0.5 }, g);
      if (p.y.lo != null) el("line", { x1: cx, x2: cx, y1: y.clamp(p.y.lo), y2: y.clamp(p.y.hi), stroke: c, "stroke-width": 2, opacity: 0.5 }, g);
      el("circle", { cx: cx, cy: cy, r: 8, fill: c, stroke: "var(--bg)", "stroke-width": 2 }, g);
      el("circle", { cx: cx, cy: cy, r: 16, "class": "hit" }, g);
      hover(g, function (e) { showTip(e, p.lab.name, [["", mx.name]].concat(tipRows(mx, p.x), [["", my.name]], tipRows(my, p.y))); });
    });
    ps.forEach(function (p) {
      var name = short(p.lab), w = name.length * 7.6, cx = x(p.x.v), cy = y(p.y.v), spots = [[12, -8], [12, 18], [-w - 12, -8], [-w - 12, 18], [-w / 2, -15], [-w / 2, 26], [12, -26], [12, 36], [-w - 12, -26], [-w - 12, 36]], best = null;
      spots.forEach(function (s) {
        var b = [cx + s[0], cy + s[1] - 13, cx + s[0] + w, cy + s[1] + 3], bad = b[0] < ml || b[2] > W || b[1] < mt - 8 ? 1e4 : 0;
        placed.forEach(function (q) { bad += Math.max(0, Math.min(b[2], q[2]) - Math.max(b[0], q[0])) * Math.max(0, Math.min(b[3], q[3]) - Math.max(b[1], q[1])); });
        if (!best || bad < best.bad) best = { bad: bad, b: b, s: s };
      });
      placed.push(best.b);
      el("text", { x: cx + best.s[0], y: cy + best.s[1], "class": "lab halo", "pointer-events": "none" }, svg, name);
    });
    var text = both + " labs report both" + (flag(mx, my) || flag(my, mx) ? ", and each score is for the same model as the " + (mx.id === "input" || my.id === "input" ? "input limit" : "price") : "") + ". That is too few points to support a trend line, so none is drawn.";
    return { svg: svg, x: x.axis, y: y.axis, text: text, pts: ps.map(function (p) { return [x(p.x.v), y(p.y.v)]; }), note: ps.length < count ? count - ps.length + " of " + count + " labs are outside the view." : "" };
  }

  /* ---------- chart: capability over time ---------- */
  function best(id) { var s = [], m = -1; D.eci_series.filter(function (r) { return r.lab === id; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; }).forEach(function (r) { if (r.eci > m) { m = r.eci; s.push({ t: T(r.date), v: r.eci, lo: r.ci_low, hi: r.ci_high, model: r.model }); } }); return s; }
  function stepPts(s, t0, t1, k) {
    var pts = [], cur = null;
    s.forEach(function (p) { if (p.t > t0) { if (cur != null) { if (!pts.length) pts.push([t0, cur]); pts.push([p.t, cur]); } pts.push([p.t, p[k]]); } cur = p[k]; });
    if (cur != null) { if (!pts.length) pts.push([t0, cur]); pts.push([t1, cur]); }
    return pts;
  }
  // date labels at a spacing that fits: years, then quarters, months, weeks and days as the span narrows
  function timeTicks(t0, t1, room) {
    var out = [], months = [1, 3, 6, 12].filter(function (k) { return (t1 - t0) / DAY / 30.44 / k <= room; })[0] || 24, d = new Date(t0), days;
    if ((t1 - t0) / DAY < 75) {
      days = [1, 2, 7, 14].filter(function (k) { return (t1 - t0) / DAY / k <= room; })[0] || 28;
      for (var t = Math.ceil(t0 / DAY) * DAY; t <= t1; t += days * DAY) out.push({ t: t, text: day(new Date(t).toISOString(), { month: "short", day: "numeric" }) + (out.length ? "" : ", " + new Date(t).getUTCFullYear()) });
      return out;
    }
    d = new Date(Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / months) * months, 1));
    for (; d.getTime() <= t1; d.setUTCMonth(d.getUTCMonth() + months)) if (d.getTime() >= t0) out.push({ t: d.getTime(), text: months >= 12 ? String(d.getUTCFullYear()) : d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }) + (!out.length || d.getUTCMonth() === 0 ? " " + d.getUTCFullYear() : "") });
    return out;
  }
  // the value of a stepped line at time t
  function stepAt(s, t) { var v = null; s.forEach(function (p) { if (p.t <= t) v = p; }); return v; }
  var clips = 0;
  function clipTo(svg, x, y, w, hh) { var id = "clip" + clips++; el("rect", { x: x, y: y, width: w, height: hh }, el("clipPath", { id: id }, svg)); return el("g", { "clip-path": "url(#" + id + ")" }, svg); }
  function raceChart(box, picked, from, tall, ribbon, zoom) {
    box.textContent = "";
    picked = picked.filter(function (id) { return byId[id] && byId[id].eci; });
    if (!frontier.length) { h("p", "Not yet fetched.", box); return null; }
    var W = box.clientWidth || 800, narrow = W < 520, H = tall, ml = 38, mr = narrow ? 112 : 124, mt = 26, mb = ribbon ? 66 : 26, t0 = T(from), t1 = T(D.generated_at);
    var pts = D.eci_series.filter(function (r) { return T(r.date) >= t0; }), front = stepPts(frontier, t0, t1, "v");
    var lo = Math.min.apply(null, pts.map(function (r) { return r.eci; })), hi = Math.max.apply(null, picked.map(function (id) { var b = best(id); return b[b.length - 1].hi; }).concat([frontier[frontier.length - 1].hi]));
    lo = Math.max(lo, front[0][1] - 40);
    picked.forEach(function (id) { var b = best(id); lo = Math.min(lo, b[b.length - 1].v); });
    var ticks = niceTicks(lo, hi, 6); lo = Math.min(lo, ticks[0]) - 1;
    var yFull = [lo, hi], x0 = zoom ? zoom.x[0] : t0, x1 = zoom ? zoom.x[1] : t1;
    if (zoom) {
      if (zoom.y) { lo = zoom.y[0]; hi = zoom.y[1]; }
      else { // fit the scores to the dates in view
        var seen = pts.filter(function (r) { return T(r.date) >= x0 && T(r.date) <= x1; }).map(function (r) { return r.eci; }), f0 = stepAt(frontier, x0), f1 = stepAt(frontier, x1), top = Math.max.apply(null, seen.concat(f1 ? f1.v : []));
        lo = Math.max(Math.min.apply(null, seen.concat(f0 ? f0.v : [])), (f0 ? f0.v : top) - 40);
        picked.forEach(function (id) { var a = stepAt(best(id), x1); if (a) { lo = Math.min(lo, a.v); if (picked.length === 1) { lo = Math.min(lo, a.lo); top = Math.max(top, a.hi); } } });
        if (!isFinite(top)) { lo = yFull[0]; top = yFull[1]; }
        var gap = Math.max(1, (top - lo) * 0.06); lo = Math.max(yFull[0], lo - gap); hi = Math.min(yFull[1], top + gap);
      }
      ticks = niceTicks(lo, hi, 6).filter(function (v) { return v <= hi; });
    }
    var sx = function (t) { return ml + (t - x0) / (x1 - x0) * (W - ml - mr); }, sy = function (v) { return mt + (hi - v) / (hi - lo) * (H - mt - mb); };
    var svg = el("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Epoch Capabilities Index over time" }, box);
    el("text", { x: 0, y: 11, "class": "tick" }, svg, "Epoch Capabilities Index");
    ticks.forEach(function (v) { el("line", { x1: ml, x2: W - mr, y1: sy(v), y2: sy(v), "class": "gl" }, svg); el("text", { x: 0, y: sy(v) + 5, "class": "tick" }, svg, v); });
    var yb = H - mb;
    timeTicks(x0, x1, (W - ml - mr) / 74).forEach(function (k) {
      el("line", { x1: sx(k.t), x2: sx(k.t), y1: yb, y2: yb + 5, "class": "ax" }, svg);
      if (sx(k.t) < W - mr - 20) el("text", { x: sx(k.t), y: yb + 19, "class": "tick" }, svg, k.text);
    });
    var plot = clipTo(svg, ml, zoom ? mt : 0, W - ml - mr, yb - (zoom ? mt : 0));
    var path = function (p) { return p.map(function (q, i) { return (i ? "L" : "M") + sx(q[0]).toFixed(1) + "," + sy(q[1]).toFixed(1); }).join(""); };
    el("path", { d: path(front), fill: "none", stroke: "var(--band)", "stroke-width": 11, "stroke-linejoin": "round" }, plot);
    var vis = pts.filter(function (r) { return r.eci >= lo && r.eci <= hi && T(r.date) >= x0 && T(r.date) <= x1; });
    vis.forEach(function (r) { if (picked.indexOf(r.lab) < 0) el("circle", { cx: sx(T(r.date)), cy: sy(r.eci), r: 3, fill: "var(--mute)" }, svg); });
    var ends = [];
    picked.forEach(function (id, i) {
      var s = best(id), last = stepAt(s, x1);
      if (picked.length === 1) { var up = stepPts(s, t0, t1, "hi"), dn = stepPts(s, t0, t1, "lo").reverse(); el("path", { d: path(up) + path(dn).replace("M", "L") + "Z", fill: ink(id), opacity: 0.14 }, plot); }
      el("path", { d: path(stepPts(s, t0, t1, "v")), fill: "none", stroke: ink(id), "stroke-width": 2.5, "stroke-linejoin": "round", "stroke-dasharray": ["none", "8 4", "2 4", "12 4 2 4"][i % 4] }, plot);
      vis.forEach(function (r) { if (r.lab === id) el("circle", { cx: sx(T(r.date)), cy: sy(r.eci), r: 4, fill: ink(id), stroke: "var(--bg)", "stroke-width": 1.5 }, svg); });
      if (last && last.v >= lo && last.v <= hi) ends.push({ id: id, name: short(byId[id]) + " " + one(last.v), at: sy(last.v) });
    });
    var ft = stepAt(frontier, x1);
    if (ft && ft.v >= lo && ft.v <= hi && picked.indexOf(ft.lab) < 0) ends.push({ name: "Frontier " + one(ft.v), at: sy(ft.v) });
    spread(ends, 0, yb).forEach(function (e) { el("path", { d: "M" + (W - mr + 2) + "," + e.at + "L" + (W - mr + 10) + "," + e.y, stroke: e.id ? ink(e.id) : "var(--mute)", "stroke-width": 2 }, svg); el("text", { x: W - mr + 14, y: e.y + 5, "class": "b" }, svg, e.name); });
    if (ribbon) {
      var ry = H - 30, runs = [];
      frontier.forEach(function (f) { var r = runs[runs.length - 1]; if (r && r.lab === f.lab) return; if (r) r.end = f.t; runs.push({ lab: f.lab, t: f.t, end: t1 }); });
      runs.forEach(function (r) {
        if (r.end <= x0 || r.t >= x1) return; var a = sx(Math.max(x0, r.t)), b = sx(Math.min(x1, r.end)), w = Math.max(1.5, b - a - 1.5), nm = short(byId[r.lab]);
        var q = el("rect", { x: a, y: ry, width: w, height: 24, fill: fill(r.lab) }, svg);
        if (w > nm.length * 7.6 + 8) { var t = el("text", { x: a + 6, y: ry + 17, "pointer-events": "none" }, svg, nm); t.style.fill = "#111"; }
        hover(q, function (e) { showTip(e, nm + " held the top score", [["", date(new Date(r.t).toISOString().slice(0, 10)) + " to " + (r.end === t1 ? "now" : date(new Date(r.end).toISOString().slice(0, 10)))]]); });
      });
      el("text", { x: W - mr + 14, y: ry + 17, "class": "tick" }, svg, "Top score");
    }
    var ring = el("circle", { r: 8, fill: "none", stroke: "var(--ink)", "stroke-width": 2, visibility: "hidden" }, svg);
    var hit = el("rect", { x: ml - 6, y: 0, width: W - ml - mr + 12, height: yb, "class": "hit" }, svg);
    hover(hit, function (e) {
      if (e.clientX == null) return; var b = svg.getBoundingClientRect(), mx = e.clientX - b.left, my = e.clientY - b.top, n = null, dd = 1e9;
      vis.forEach(function (r) { var q = Math.hypot(sx(T(r.date)) - mx, sy(r.eci) - my); if (q < dd) { dd = q; n = r; } });
      if (dd > 40) { ring.setAttribute("visibility", "hidden"); hideTip(); return; }
      ring.setAttribute("cx", sx(T(n.date))); ring.setAttribute("cy", sy(n.eci)); ring.setAttribute("visibility", "visible");
      showTip(e, short(byId[n.lab]) + ", " + date(n.date), [[one(n.eci), n.model], [one(n.ci_low) + " to " + one(n.ci_high), "90% credible interval"]]);
    });
    hit.addEventListener("pointerleave", function () { ring.setAttribute("visibility", "hidden"); });
    return { svg: svg, x: { full: [t0, t1], cur: [x0, x1], a: ml, b: W - mr }, y: { full: yFull, cur: [lo, hi], a: yb, b: mt }, note: x1 < t1 - DAY / 2 ? "Labels at the right give the best score on " + date(new Date(x1).toISOString()) + "." : "" };
  }

  /* ---------- views ---------- */
  // one headline per area of the site; each links to its own view. Spending and hardware are not lab measures, so they are read directly
  function headlines() {
    var g = h("section", null, view, "heads"), my = function (x) { return monthYear(x.date); }; g.setAttribute("aria-label", "Headline metrics");
    var add = function (area, href, big, title, text) { var a = link(null, href, g, "headline"), p; h("h2", area, a); h("div", big, a, "fig"); p = h("p", null, a); h("b", title, p); h("span", text, p); };
    var lead = function (area, id, href, fmt, title, text) {
      var m = M[id], rs = rows(m); if (!rs.length) return;
      var x = rs[0].x, top = rs.filter(function (r) { return r.x.v === x.v; }), next = rs[top.length], close = next && x.lo != null && above(m, rs[0], next) === 0;
      add(area, href, fmt(x.v), list(top.map(function (r) { return short(r.lab); })) + ", " + title + ".", text(x) + (next ? close ? " Too close to call with " + short(next.lab) + " at " + fmt(next.x.v) + "." : " " + short(next.lab) + " is next at " + fmt(next.x.v) + "." : ""));
    };
    lead("Capability", "eci", "#capability", whole, "best capability score", function (x) { return "Epoch Capabilities Index, " + x.model + (x.more ? " (limited access)" : "") + ", " + my(x) + "."; });
    lead("Economics", "revenue", "#compare-revenue", usd, "highest annualized revenue", function (x) { return "Reported, " + my(x) + "."; });
    lead("Use", "business", "#compare-business", pct, "highest business adoption", function (x) { return "Share of Ramp's U.S. business customers paying the lab, " + my(x) + "."; });
    var cos = D.sec.map(function (s) { return { name: s.company, p: shares(s) }; }).filter(function (c) { return c.p.length; }).sort(function (a, b) { return last(b.p).value - last(a.p).value; });
    if (cos.length) {
      var q = last(cos[0].p), was = yearAgo(cos[0].p, "end"), w = function (v) { return Math.round(v * 100) + "%"; };
      add("Spending", "#spending", w(q.value), cos[0].name + "'s capex as a share of its operating cash flow.", "Highest of " + cos.length + " companies, four quarters to " + monthYear(q.end) + "." + (was ? " A year earlier: " + w(was.value) + "." : ""));
    }
    var gpu = D.hardware && D.hardware.gpus && D.hardware.gpus.gpus.filter(function (x) { return x.on_demand.length; })[0];
    if (gpu) {
      var n = last(gpu.on_demand), y = yearAgo(gpu.on_demand, "week"), c = y && change(y.value, n.value);
      add("Hardware", "#hardware", cents(n.value), "An hour to rent one Nvidia " + gpu.name + " GPU.", "Median on-demand list price, week of " + day(n.week, { month: "short", day: "numeric" }) + (n.week === D.hardware.gpus.week && T(D.generated_at) < T(D.hardware.gpus.week_end) + DAY ? " so far" : "") + "." + (c ? " " + c.charAt(0).toUpperCase() + c.slice(1) + " from a year earlier." : ""));
    }
  }
  function overview() {
    headlines();
    h("p", "The large number on each tile is the lab's best score on the Epoch Capabilities Index, which combines results from many AI benchmarks. Higher is better. It is not a percentage: for scale, Claude 3.5 Sonnet (June 2024) is set at 130 and GPT-5 (August 2025) at 150.", view, "intro");
    var g = h("section", null, view, "tiles"), t0 = T("2025-01-01"), t1 = T(D.generated_at), W = 300, H = 52, lo = 118, hi = 180;
    var pth = function (p) { return p.map(function (q, i) { return (i ? "L" : "M") + ((q[0] - t0) / (t1 - t0) * W).toFixed(1) + "," + Math.max(1, Math.min(H, (hi - q[1]) / (hi - lo) * H)).toFixed(1); }).join(""); };
    var front = stepPts(frontier, t0, t1, "v");
    labs.forEach(function (l) {
      var a = link(null, "#lab-" + l.id, g, "tile"), e = l.eci; a.style.background = fill(l.id);
      h("h2", short(l), a); var sc = h("div", null, a, "score"); h("div", e ? whole(e.value) : "–", sc, "big"); h("span", "Capability score", sc);
      var dl = h("dl", null, a);
      TILE_ROWS.forEach(function (id) {
        var m = M[id], x = m.get(l); h("dt", { behind: x && x.text ? "Position" : "Time behind", revenue: "Annualized revenue", business: "Business adoption", price: "Output price, 1M tokens" }[id] || m.name, dl).textContent += x && old(x.date) && m.src !== "epoch_benchmarks" ? ", " + monthYear(x.date) : "";
        h("dd", x ? show(m, x) : "n/a", dl);
      });
      h("p", e ? e.model + (e.access === "Limited access" ? " (limited access)" : "") + ", 90% credible interval " + whole(e.ci[0]) + "–" + whole(e.ci[1]) : "No score yet", a);
      if (!e) return;
      var s = stepPts(best(l.id), t0, t1, "v"), svg = el("svg", { viewBox: "0 0 " + W + " " + H, preserveAspectRatio: "none", "aria-hidden": "true" }, a);
      el("path", { d: pth(front) + pth(s.slice().reverse()).replace("M", "L") + "Z", fill: "#111", opacity: 0.16 }, svg);
      el("path", { d: pth(s), fill: "none", stroke: "#111", "stroke-width": 2.5, "vector-effect": "non-scaling-stroke" }, svg);
    });
    var p = h("div", null, view, "page"), b = h("section", null, p);
    h("h2", "Latest models and their scores", b);
    var ul = h("ul", null, b, "feed cols"), cut = t1 - 30 * DAY, bests = {}; labs.forEach(function (l) { best(l.id).forEach(function (s) { bests[l.id + s.model] = 1; }); });
    var fr = {}; frontier.forEach(function (f) { fr[f.lab + f.model] = 1; });
    D.eci_series.filter(function (r) { return T(r.date) >= cut; }).sort(function (x, y) { return x.date < y.date ? 1 : x.date > y.date ? -1 : y.eci - x.eci; }).slice(0, 8).forEach(function (r) {
      var li = h("li", null, ul), k = r.lab + r.model; h("time", day(r.date, { month: "short", day: "numeric" }), li);
      var s = h("span", null, li); h("span", null, s, "sw").style.background = ink(r.lab); link(r.model, "#lab-" + r.lab, s); h("span", fr[k] ? " new top score" : bests[k] ? " its lab's best" : "", s, "dim"); h("b", one(r.eci), li);
    });
    var dt = h("details", null, p); h("summary", "What these numbers mean, and sources", dt); var dl = h("dl", null, dt, "defs");
    [["90% credible interval", "Epoch's model gives a 90% probability that the true score is in this range."],
      ["Line and shading", "The lab's best score since January 2025, and its gap to the best score by any lab."],
      ["Time behind", "How long ago any lab first matched the score. Calculated; the chart is under Compare."],
      ["Annualized revenue", "Usually a recent period's revenue scaled to a full year. Reported, not audited. n/a: part of a larger company."],
      ["Business adoption", "Share of Ramp's U.S. business customers that paid the lab in the month. A business can pay several labs. n/a: not reported by Ramp."],
      ["Capex", "Capital expenditures: cash paid for property and equipment, for every purpose and not only AI. The share of operating cash flow is calculated."],
      ["Output price", "US$ per million tokens (word pieces) the lab's flagship model writes."],
      ["Sources", ["eci"].concat(TILE_ROWS).filter(function (id, i, a) { return a.findIndex(function (q) { return M[q].src === M[id].src; }) === i; }).map(function (id) { return M[id].name + ": " + source(M[id].src).replace("Source: ", ""); }).concat(["sec", "gpu_prices"].filter(function (k) { return D.sources[k]; }).map(function (k) { return MARKET[k] + ": " + source(k).replace("Source: ", ""); })).join(" ")]
    ].forEach(function (d) { h("dt", d[0], dl); h("dd", d[1], dl); });
  }

  // labs in index order, split wherever every lab above the line is at least 95% likely to be ahead of every lab below it; null without the draws
  function groups() {
    if (!BEATS) return null;
    var rs = rows(M.eci), out = [];
    rs.forEach(function (r, i) {
      var split = rs.slice(0, i).every(function (a) { return rs.slice(i).every(function (b) { return chance(a.lab.id, b.lab.id) >= 0.95; }); });
      if (split) out.push([]);
      out[out.length - 1].push(short(r.lab));
    });
    return out;
  }
  function groupText(gs) {
    if (gs.length < 2) return "No: Epoch's scores are too close to separate the labs into groups.";
    var n = ["", "", "two", "three", "four", "five", "six", "seven", "eight"][gs.length] || gs.length;
    // neighbors in a group can still be clearly ordered, so only claim what the draws show
    var rs = rows(M.eci), k = 0, tight = gs.every(function (g) { var start = k; k += g.length; return g.every(function (_, i) { return !i || chance(rs[start + i - 1].lab.id, rs[start + i].lab.id) < 0.95; }); });
    return "Epoch's scores put the labs in " + n + " clear groups: " + gs.map(list).join("; then ") + "." + (gs.length === rs.length ? "" : tight ? " Within a group, each lab is too close to call with the next." : " Within a group, some labs are too close to call.");
  }
  // who has the top score on each test, then who is too close to that score to call
  function topText(ms) {
    var tops = [], close = [], names = function (a) { return list(a.map(function (r) { return short(r.lab); })); };
    ms.forEach(function (m) {
      var rs = rows(m), top = rs.filter(function (r) { return r.x.v === rs[0].x.v; }), near = rs.slice(top.length).filter(function (r) { return above(m, rs[0], r) === 0; }), on = " on " + (m.id === "eci" ? "the Epoch index" : m.name);
      tops.push(names(top) + on); if (near.length) close.push(names(near) + on);
    });
    return list(tops) + "." + (close.length ? " Too close behind to call: " + close.join("; ") + "." : "");
  }

  var pickedRace = ["openai", "anthropic", "google"], since = "2025-01-01";
  function capability() {
    var p = h("div", null, view, "page"), two = h("div", null, p, "two"), a = h("section", null, two), b = h("section", null, two);
    h("h2", "Who is ahead, and by how much?", a);
    h("p", "Every dot is a model Epoch has scored. The gray band is the best score by any lab. Pick the labs to trace.", a, "sub");
    var ctl = h("div", null, a, "controls");
    seg(ctl, "Time range", [["2023-02-01", "Since 2023"], ["2025-01-01", "Since 2025"], ["2026-01-01", "2026"]], since, function (v) { since = v; views = {}; route(); });
    toggles(ctl, "Labs to trace", labs.filter(function (l) { return l.eci; }).map(function (l) { return { id: l.id, name: short(l), color: ink(l.id) }; }), function (id) { return pickedRace.indexOf(id) >= 0; },
      function (id, on) { if (on) pickedRace.push(id); else pickedRace.splice(pickedRace.indexOf(id), 1); });
    var c = h("div", null, a, "chart"); zoomChart(c, "race", { name: "scores over time", y: "box", end: true }, function (z) { return raceChart(c, pickedRace, since, 470, true, z); });
    var gs = groups();
    h("h2", "Is the order settled?", b); h("p", gs ? groupText(gs) : finding(M.eci), b, "sub");
    var d = h("div", null, b, "chart"); d.style.marginTop = "14px"; zoomChart(d, "order", { name: M.eci.name }, function (z) { return barChart(d, M.eci, false, 38, z && z.x); });
    if (gs) h("p", "Two labs fall in different groups only if the higher one's best model wins in at least 95% of Epoch's " + D.lead.draws + " posterior draws, each one plausible set of scores for every model (calculated). Lines can overlap between groups because errors are shared between models. " + source("epoch_benchmarks"), b, "note");
    var ts = SCORES.map(function (id) { return M[id]; }).filter(function (m) { return rows(m).length; }), ls = rows(M.eci).map(function (r) { return r.lab; });
    h("h2", "Who has the top score on each test?", a).style.marginTop = "28px";
    h("p", topText(ts), a, "sub");
    var t = h("table", null, h("div", null, a, "scroll"), "nums"), hr = h("tr", null, h("thead", null, t)), tb = h("tbody", null, t); t.style.marginTop = "10px";
    h("th", "Test", hr); ls.forEach(function (l) { link(short(l), "#lab-" + l.id, h("th", null, hr)); });
    ts.forEach(function (m) {
      var tr = h("tr", null, tb), nm = h("td", null, tr), top = rows(m)[0].x.v; link(m.id === "eci" ? "Epoch index" : m.name, "#compare-" + m.id, nm);
      ls.forEach(function (l) {
        var x = m.get(l), td = h("td", null, tr), end = function (v) { return whole(m.max === 1 ? v * 100 : v); };
        if (!x) { td.textContent = "–"; td.className = "dim"; return; }
        h(x.v === top ? "b" : "span", m.fmt(x.v), td);
        if (x.lo != null) h("span", end(x.lo) + "–" + end(x.hi), td, "u");
      });
    });
    h("p", "Bold marks the top score; the range under each score is its 90% interval, approximate and calculated for APEX-Agents and MirrorCode. The index is in points, the other two in % of attempts passed. Each score is the lab's best on that test, so the model can differ between rows. APEX-Agents and MirrorCode also feed into Epoch's index. " + source("epoch_benchmarks"), a, "note");
  }

  var useLog = {}, against = "", hidden = {};
  function compare(id) {
    var m = M[id] || M[DEFAULT_MEASURE], p = h("div", null, view, "page"), g = h("div", null, p, "compare"), rail = h("nav", null, g, "rail"), main = h("section", null, g), grp = "";
    rail.setAttribute("aria-label", "Measures");
    var rp = h("label", "Measure", main, "f railpick"), sel = h("select", null, rp); sel.id = "measure";
    MEASURES.forEach(function (x) {
      if (x.group !== grp) { grp = x.group; h("h3", grp, rail); }
      var a = link(x.name, "#compare-" + x.id, rail); if (x === m) a.setAttribute("aria-current", "page");
      var o = h("option", x.name, sel); o.value = x.id; o.selected = x === m;
    });
    sel.onchange = function () { location.hash = "compare-" + sel.value; };
    h("h2", m.name, main).style.marginTop = "0"; h("p", m.about, main, "sub");
    var ctl = h("div", null, main, "controls"), lb = h("label", "Plot against", ctl, "f"), s2 = h("select", null, lb); s2.id = "against";
    [["", "Nothing, just rank the labs"]].concat(MEASURES.filter(function (x) { return x !== m; }).map(function (x) { return [x.id, x.name]; })).forEach(function (o) { var q = h("option", o[1], s2); q.value = o[0]; q.selected = o[0] === against; });
    s2.onchange = function () { against = s2.value; views = {}; route(); };
    var other = against && against !== m.id ? M[against] : null;
    if (m.log && !other) seg(ctl, "Scale", [[false, "Linear"], [true, "Log"]], !!useLog[m.id], function (v) { useLog[m.id] = v; views = {}; route(); });
    if (!other) { h("p", finding(m), main, "finding"); h("p", m.unit.charAt(0).toUpperCase() + m.unit.slice(1) + (useLog[m.id] ? " (log scale: each gridline is a multiple of the last)" : ""), main, "unit"); }
    var has = function (q) { return function (l) { var x = q.get(l); return x && x.v != null; }; }, able = labs.filter(has(m)); if (other) able = able.filter(has(other));
    if (able.length > 1) { if (able.every(function (l) { return hidden[l.id]; })) hidden = {}; toggles(h("div", null, main, "controls"), "Labs shown", able.map(function (l) { return { id: l.id, name: short(l), color: ink(l.id) }; }), function (id) { return !hidden[id]; }, function (id, on) { hidden[id] = !on; }); }
    var c = h("div", null, main, "chart"), n = h("p", "", main, "note"), miss = labs.filter(function (l) { return able.indexOf(l) < 0; }).map(short);
    zoomChart(c, "compare", { name: m.name, y: other ? "both" : "" }, function (z) {
      var g = other ? scatter(c, other, m, z, hidden) : barChart(c, m, !!useLog[m.id], 0, z && z.x, hidden), off = able.filter(function (l) { return hidden[l.id]; }).map(short);
      n.textContent = (off.length ? "Hidden by you: " + list(off) + (other ? ". " : "; the sentence above still covers every lab. ") : "") + (other ? (g ? g.text + " " : "") + source(m.src) + " " + source(other.src) : (miss.length ? "Not shown: " + list(miss) + " (" + (m.none || "no data") + "). " : "") + source(m.src));
      return g;
    });
  }

  var vs = {};
  function lab(l) {
    var e = l.eci, hd = h("div", null, view, "labhead"); hd.style.background = fill(l.id);
    h("h2", l.name, hd);
    if (e) { h("div", whole(e.value), hd, "big"); h("p", "Epoch Capabilities Index, 90% credible interval " + whole(e.ci[0]) + " to " + whole(e.ci[1]) + ". Set by " + e.model + ", " + monthYear(e.date) + (e.access === "Limited access" ? ", which has limited access." : "."), hd); }
    var nav = h("div", null, view, "labnav"), pick = h("div", null, nav, "pick");
    labs.forEach(function (x) { var a = link(null, "#lab-" + x.id, pick); dot(a, x.id); h("span", short(x), a); if (x === l) a.setAttribute("aria-current", "page"); });
    var lb = h("label", "Compare with", nav, "f"), sel = h("select", null, lb), o = vs.id && vs.id !== l.id ? byId[vs.id] : null; sel.id = "vs";
    [["", "No one"]].concat(labs.filter(function (x) { return x !== l; }).map(function (x) { return [x.id, x.name]; })).forEach(function (q) { var n = h("option", q[1], sel); n.value = q[0]; n.selected = !!o && o.id === q[0]; });
    sel.onchange = function () { vs.id = sel.value; route(); };
    var p = h("div", null, view, "page"), half = h("div", null, p, "half"), a = h("section", null, half), b = h("section", null, half);
    h("h3", "Capability over time", a);
    h("p", o ? (chance(l.id, o.id) == null ? "" : "Chance that " + short(l) + " is ahead of " + short(o) + ": " + prob(chance(l.id, o.id)) + ".") : e ? (M.behind.get(l).v ? "Another lab first matched this score " + (M.behind.get(l).v < 1 ? "less than a month" : one(M.behind.get(l).v) + " months") + " ago." : short(l) + " holds the top score.") : "", a, "sub");
    var c = h("div", null, a, "chart"); c.style.marginTop = "10px"; zoomChart(c, "lab", { name: "scores over time", y: "box", end: true }, function (z) { return raceChart(c, o ? [l.id, o.id] : [l.id], "2025-01-01", 320, false, z); });
    h("p", (o ? "" : "Shading is the 90% credible interval (the range with a 90% probability of holding the score) for the lab's best model. ") + "The gray band is the best score by any lab; gray dots are other labs' models.", a, "note");
    var mine = D.eci_series.filter(function (r) { return r.lab === l.id; }).sort(function (x, y) { return x.date < y.date ? 1 : -1; }).slice(0, 6);
    h("h3", "Latest models and their scores", a).style.marginTop = "22px";
    var ul = h("ul", null, a, "feed");
    mine.forEach(function (r) { var li = h("li", null, ul); li.style.gridTemplateColumns = "96px minmax(0,1fr) auto"; h("time", date(r.date), li); h("span", r.model, li); h("b", one(r.eci), li); });
    h("h3", o ? short(l) + " and " + short(o) : "Where it stands on every measure", b);
    var t = h("table", null, h("div", null, b, "scroll")), hr = h("tr", null, h("thead", null, t)); t.style.marginTop = "10px";
    ["Measure", short(l), o ? short(o) : "Rank", ""].slice(0, 3).forEach(function (x) { h("th", x, hr); });
    var tb, grp;
    MEASURES.forEach(function (m) {
      var x = m.get(l), y = o && m.get(o); if (o && !x && !y) return;
      if (m.group !== grp) { grp = m.group; tb = h("tbody", null, t); var gh = h("th", grp, h("tr", null, tb), "grp"); gh.colSpan = 3; gh.scope = "rowgroup"; }
      var tr = h("tr", null, tb); var nm = h("td", null, tr); link(m.name, "#compare-" + m.id, nm); h("span", m.unit, nm, "u");
      var td = h("td", x ? show(m, x) : m.none || "–", tr, x ? "" : "dim");
      if (x && x.date && old(x.date)) h("span", " " + monthYear(x.date), td, "dim");
      if (x && x.url) { td.textContent = ""; link(m.fmt(x.v), x.url, td).rel = "noopener"; if (old(x.date)) h("span", " " + monthYear(x.date), td, "dim"); }
      if (o) h("td", y ? show(m, y) : m.none || "–", tr, y ? "" : "dim"); else { var rk = rank(m, l), rc = h("td", rk ? rk.text : "–", tr, "dim rank"); if (rk && rk.note) h("span", rk.note, rc, "u"); }
    });
    h("p", (o ? "" : "Ranks go by value, highest first, or shortest time behind first. “Too close to call” means the gap is within the measure's published uncertainty, so the order could be the other way round. ") + "Linked figures open their source.", b, "note");
    var par = D.sec.filter(function (s) { return s.company === PARENT[l.id]; })[0], r4 = par && last(shares(par));
    if (r4) { var q = h("p", null, b, "sub"); q.appendChild(document.createTextNode(par.company + ", " + par.role.charAt(0).toLowerCase() + par.role.slice(1) + ", had capital expenditures (capex) equal to " + Math.round(r4.value * 100) + "% of its operating cash flow over the last four quarters. ")); link("See spending", "#spending", q); }
  }

  /* ---------- spending ---------- */
  var offCo = {}, COMPANY = { Alphabet: "google", Meta: "meta", Microsoft: "openai", Amazon: "anthropic" };
  // height of a line between two quarters, where it crosses the edge of the view
  function lineAt(p, t) { for (var i = 1; i < p.length; i++) { var a = T(p[i - 1].end), b = T(p[i].end); if (t >= a && t <= b) return p[i - 1].value + (p[i].value - p[i - 1].value) * (t - a) / (b - a); } return null; }
  // o (optional): {label, none: message without data, color: {name: css}, dense: many points, so no dots or tab stops, tip(point)}
  function lines(box, series, f, ref, tf, zoom, o) {
    o = o || {};
    box.textContent = "";
    if (!series.length) { h("p", o.none || "No valid figures for the latest quarter.", box); return null; }
    var W = box.clientWidth || 560, H = 380, ml = 44, mr = 118, mt = 10, mb = 28, all = []; series.forEach(function (s) { s.p.forEach(function (q) { all.push(q); }); });
    var t0 = Math.min.apply(null, all.map(function (q) { return T(q.end); })), t1 = Math.max.apply(null, all.map(function (q) { return T(q.end); })), hi = Math.max.apply(null, all.map(function (q) { return q.value; }).concat(ref ? [1] : []));
    var tk = niceTicks(0, hi, 5); if (tk[tk.length - 1] < hi) tk.push(tk[tk.length - 1] + tk[1]); hi = tk[tk.length - 1];
    var lo = 0, yFull = [0, hi], x0 = zoom ? zoom.x[0] : t0, x1 = zoom ? zoom.x[1] : t1, inX = function (q) { return T(q.end) >= x0 - DAY && T(q.end) <= x1 + DAY; };
    if (zoom) {
      if (zoom.y) { lo = zoom.y[0]; hi = zoom.y[1]; }
      else { // fit the amounts to the quarters in view
        var seen = []; series.forEach(function (s) { seen = seen.concat(s.p.filter(inX).map(function (q) { return q.value; }), [lineAt(s.p, x0), lineAt(s.p, x1)].filter(function (v) { return v != null; })); });
        if (seen.length) { var a = Math.min.apply(null, seen), b = Math.max.apply(null, seen), gap = (b - a) * 0.08 || b * 0.05; lo = Math.max(0, a - gap); hi = Math.min(hi, b + gap); }
      }
      tk = niceTicks(lo, hi, 5).filter(function (v) { return v <= hi; });
    }
    var sx = function (d) { return ml + (T(d) - x0) / (x1 - x0) * (W - ml - mr); }, sy = function (v) { return mt + (hi - v) / (hi - lo) * (H - mt - mb); };
    var svg = el("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "group", "aria-label": o.label || "Lines by company" }, box);
    tk.forEach(function (v) { el("line", { x1: ml, x2: W - mr, y1: sy(v), y2: sy(v), "class": v ? "gl" : "ax" }, svg); el("text", { x: 0, y: sy(v) + 5, "class": "tick" }, svg, tf(v)); });
    var refText; if (ref && lo <= 1 && hi >= 1) { el("line", { x1: ml, x2: W - mr, y1: sy(1), y2: sy(1), stroke: "var(--ink-2)", "stroke-width": 1.5, "stroke-dasharray": "6 4" }, svg); refText = el("text", { x: ml + 4, y: sy(1) + 17, "class": "tick halo", "pointer-events": "none" }, svg, W < 480 ? "100%" : "100% of operating cash flow"); }
    // label the quarter ends that most of the companies share
    var count = {}; all.filter(inX).forEach(function (q) { count[q.end] = (count[q.end] || 0) + 1; });
    var most = Math.max.apply(null, Object.keys(count).map(function (d) { return count[d]; })), qs = Object.keys(count).filter(function (d) { return count[d] === most; }).sort(), every = Math.ceil(qs.length / Math.max(1, (W - ml - mr) / 58));
    if (o.dense) { // dates are not shared evenly, so pick labels by the room between them, from the latest back
      var room = Infinity; every = 1;
      qs = Object.keys(count).sort().reverse().filter(function (d) { var ok = room - sx(d) >= 58; if (ok) room = sx(d); return ok; }).reverse();
    }
    qs.forEach(function (d, i) { if ((qs.length - 1 - i) % every === 0) el("text", { x: sx(d), y: H - 6, "text-anchor": "middle", "class": "tick" }, svg, o.dense && x1 - x0 < 200 * DAY ? day(d, { month: "short", day: "numeric" }) : day(d, { month: "short", year: "2-digit" }).replace(" ", " ’")); });
    var plot = clipTo(svg, ml - 5, mt - 6, W - ml - mr + 10, H - mt - mb + 12), ends = [];
    series.forEach(function (s) {
      var c = o.color ? o.color[s.name] : COMPANY[s.name] ? ink(COMPANY[s.name]) : "var(--ink)", L = last(s.p), at = L && T(L.end) <= x1 + DAY ? L.value : lineAt(s.p, x1);
      el("path", { d: s.p.map(function (q, i) { return (i ? "L" : "M") + sx(q.end) + "," + sy(q.value); }).join(""), fill: "none", stroke: c, "stroke-width": 2.5 }, plot);
      s.p.forEach(function (q) {
        if (!inX(q) || q.value < lo || q.value > hi) return;
        if (!o.dense || q === L) el("circle", { cx: sx(q.end), cy: sy(q.value), r: 4, fill: c, stroke: "var(--bg)", "stroke-width": 1.5 }, svg);
        var z = el("circle", Object.assign({ cx: sx(q.end), cy: sy(q.value), r: o.dense ? 8 : 13, "class": "hit" }, o.dense ? {} : { tabindex: 0, role: "img", "aria-label": s.name + ", " + date(q.end) + ": " + f(q.value) }), svg);
        hover(z, function (e) { if (o.tip) showTip(e, s.name, o.tip(q)); else showTip(e, s.name, [[f(q.value), "to " + date(q.end)], q.method && ["", q.method === "calculated" ? "calculated from year-to-date filings" : "reported"]]); });
      });
      // a value is printed only for the latest quarter; between quarters the label is just the name
      if (at != null && at >= lo && at <= hi) ends.push({ name: s.name + (at === L.value ? " " + f(at) : ""), at: sy(at), x: at === L.value ? sx(L.end) : 0 });
    });
    spread(ends, mt, H - mb).forEach(function (e) { el("text", { x: Math.max(e.x, W - mr) + 12, y: e.y + 5, "class": "b" }, svg, e.name); });
    if (refText) svg.appendChild(refText);
    return { svg: svg, x: { full: [t0, t1], cur: [x0, x1], a: ml, b: W - mr }, y: { full: yFull, cur: [lo, hi], a: H - mb, b: mt } };
  }
  // trailing four-quarter shares, or none if the company's latest quarter has no valid share
  function shares(c) {
    var t = c.capex_ratio.trailing_4q, q = c.capex.quarters;
    return t.length && q.length && t[t.length - 1].end === q[q.length - 1].end ? t : [];
  }
  function last(p) { return p[p.length - 1]; }
  function spending() {
    var p = h("div", null, view, "page"); h("h2", "Capital expenditures (capex) behind the labs", p);
    if (!D.sec.length) { h("p", "Not yet fetched.", p); return; }
    var sr = D.sec.map(function (c) { return { name: c.company, p: shares(c) }; }).filter(function (c) { return c.p.length; }), top = sr.slice().sort(function (a, b) { return last(b.p).value - last(a.p).value; })[0];
    if (top) {
      var now = last(top.p), was = top.p.filter(function (q) { var d = (T(now.end) - T(q.end)) / DAY; return d > 350 && d < 380; })[0], w = function (v) { return Math.round(v * 100) + "%"; };
      h("p", top.name + "'s capex equaled " + w(now.value) + " of its operating cash flow, the cash its business generated, over the last four quarters" + (was ? ", compared with " + w(was.value) + " a year earlier" : "") + ".", p, "finding");
    }
    toggles(h("div", null, p, "controls"), "Companies shown", D.sec.map(function (s) { return { id: s.company, name: s.company, color: COMPANY[s.company] ? ink(COMPANY[s.company]) : "var(--ink)" }; }), function (id) { return !offCo[id]; }, function (id, on) { offCo[id] = !on; });
    var shown = function (s) { return !offCo[s.name]; }, half = h("div", null, p, "half"), a = h("section", null, half), b = h("section", null, half); half.style.marginTop = "20px";
    h("h3", "Capex as % of operating cash flow, trailing four quarters", a); var c = h("div", null, a, "chart"); c.style.marginTop = "12px";
    zoomChart(c, "share", { name: "capex as a percentage of operating cash flow", y: "box", end: true }, function (z) { return lines(c, sr.filter(shown), function (v) { return Math.round(v * 100) + "%"; }, true, function (v) { return +(v * 100).toFixed(1) + "%"; }, z); });
    h("h3", "Capex per quarter, US$ billions", b); var d = h("div", null, b, "chart"); d.style.marginTop = "12px";
    zoomChart(d, "capex", { name: "capex", y: "box", end: true }, function (z) { return lines(d, D.sec.map(function (s) { return { name: s.company, p: s.capex.quarters }; }).filter(function (s) { return s.p.length && shown(s); }), function (v) { return "$" + (v / 1e9).toFixed(1) + "B"; }, false, function (v) { return "$" + +(v / 1e9).toFixed(2) + "B"; }, z); });
    h("p", D.sec.map(function (s) { return s.company + ": " + s.role.charAt(0).toLowerCase() + s.role.slice(1); }).join(". ") + ". Capex is cash paid for property, equipment and similar assets. It covers every purpose, not only AI, and leaves out assets acquired through leases. Percentages are calculated. " + source("sec"), p, "note");
    var dt = h("details", null, p); h("summary", "Every quarter as a table", dt); var t = h("table", null, h("div", null, dt, "scroll"), "nums"), hr = h("tr", null, h("thead", null, t));
    ["Company", "Quarter ending", "Revenue", "Capex", "Method", "Operating cash flow", "Method", "Capex as % of cash flow, quarter (calculated)", "Capex as % of cash flow, four quarters (calculated)", "SEC tag"].forEach(function (x) { h("th", x, hr); }); var tb = h("tbody", null, t), bn = function (q) { return q ? "$" + (q.value / 1e9).toFixed(1) + "B" : "–"; };
    D.sec.forEach(function (s) { s.capex.quarters.slice().reverse().forEach(function (q) { var at = function (o) { return o.filter(function (z) { return z.end === q.end; })[0]; }, tr = h("tr", null, tb), r = at(s.capex_ratio.trailing_4q), o = at(s.operating_cash_flow.quarters), r1 = at(s.capex_ratio.quarters);
      [s.company, date(q.end), bn(at(s.revenue.quarters)), bn(q), q.method, bn(o), o ? o.method : "–", r1 ? pct(r1.value) : "–", r ? pct(r.value) : "–", s.capex.tag || "–"].forEach(function (v) { h("td", v, tr); }); }); });
  }

  /* ---------- hardware costs: market-wide prices, not tied to a lab ---------- */
  var offGpu = {}, gpuKind = "on_demand", GPU = { H100: "var(--g-1)", H200: "var(--g-2)", B200: "var(--g-3)", B300: "var(--g-4)" }, TERMS = [1, 3, 6, 12, 24, 36];
  var cents = function (v) { return "$" + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  // the point about a year before the last one, or null
  function yearAgo(p, key) { var n = T(last(p)[key]); return p.filter(function (q) { var d = (n - T(q[key])) / DAY; return d > 355 && d < 376; })[0] || null; }
  function change(a, b) { var c = Math.round((b / a - 1) * 100); return c === 0 ? "unchanged" : (c > 0 ? "up " : "down ") + Math.abs(c) + "%"; }
  function row(tr, cells) { cells.forEach(function (c) { var td = h("td", c[0], tr); if (c[1]) h("span", c[1], td, "u"); }); }
  function head(t, names) { var hr = h("tr", null, h("thead", null, t)); names.forEach(function (n) { var pair = Array.isArray(n), th = h("th", pair ? n[0] : n, hr); if (pair) h("span", n[1], th, "u"); }); return h("tbody", null, t); }
  function hardware() {
    var X = D.hardware || {}, G = X.gpus, p = h("div", null, view, "page"); h("h2", "What AI hardware costs", p);
    h("p", "Market prices for the chips and memory every lab depends on. They are not what any one lab pays.", p, "sub");
    if (!G) h("p", "GPU prices: not yet fetched.", p);
    else {
      var first = G.gpus.filter(function (g) { return g.on_demand.length; })[0];
      if (first) {
        var now = last(first.on_demand), was = yearAgo(first.on_demand, "week");
        h("p", "The median on-demand list price to rent one " + first.name + ", an Nvidia AI chip, is " + cents(now.value) + " an hour" + (was ? ", " + change(was.value, now.value) + " from a year earlier" : "") + ".", p, "finding");
      }
      var bar = h("div", null, p, "controls"), seg = h("div", null, bar, "seg"); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Price type");
      [["on_demand", "On-demand"], ["spot", "Spot (interruptible)"]].forEach(function (k) { var b = h("button", k[1], seg); b.type = "button"; b.id = "kind-" + k[0]; b.setAttribute("aria-pressed", String(gpuKind === k[0])); b.onclick = function () { gpuKind = k[0]; route(); }; });
      toggles(bar, "GPUs shown", G.gpus.map(function (g) { return { id: g.name, name: g.name, color: GPU[g.name] }; }), function (id) { return !offGpu[id]; }, function (id, on) { offGpu[id] = !on; });
      var half = h("div", null, p, "half"), a = h("section", null, half), b = h("section", null, half);
      h("h3", (gpuKind === "spot" ? "Spot (interruptible)" : "On-demand") + " rental, US$ per GPU per hour", a);
      h("p", gpuKind === "spot" ? "Spare capacity the provider can take back at short notice. Not a commodity-style spot price." : "Pay by the hour with no commitment.", a, "sub");
      var c = h("div", null, a, "chart"), kind = gpuKind; c.style.marginTop = "12px";
      zoomChart(c, "gpu-" + kind, { name: "GPU rental prices", y: "box", end: true }, function (z) {
        return lines(c, G.gpus.filter(function (g) { return !offGpu[g.name] && g[kind].length; }).map(function (g) { return { name: g.name, p: g[kind].map(function (q) { return { end: q.week, value: q.value, n: q.providers }; }) }; }),
          cents, false, function (v) { return "$" + +v.toFixed(2); }, z, { label: "GPU rental price by week", color: GPU, dense: true, none: "No week has enough providers.", tip: function (q) { return [[cents(q.value), "week of " + date(q.end)], ["", "median of " + q.n + " providers"]]; } });
      });
      h("h3", "On-demand and reserved prices, by term", b); h("p", "US$ per GPU per hour, with the number of providers in brackets. Reserved prices are advertised rates for committing to a fixed term, not a forecast.", b, "sub");
      var t = h("table", null, h("div", null, b, "scroll"), "nums"), tb = head(t, ["Term"].concat(G.gpus.map(function (g) { return g.name; }))); t.style.marginTop = "12px";
      var cell = function (q) { return q && q.providers >= G.min_providers ? [cents(q.value), "(" + q.providers + ")"] : ["–", "too few"]; };
      var newest = function (g, k) { var q = last(g[k]); return q && q.week === G.week ? q : null; };
      row(h("tr", null, tb), [["On-demand"]].concat(G.gpus.map(function (g) { return cell(newest(g, "on_demand")); })));
      TERMS.forEach(function (m) { row(h("tr", null, tb), [[m === 1 ? "1 month" : m + " months"]].concat(G.gpus.map(function (g) { return cell(g.reserved.filter(function (q) { return q.months === m; })[0]); }))); });
      h("p", "Week of " + date(G.week) + ". Different providers quote different terms, so prices do not fall evenly with length. No exchange publishes a GPU forward curve (prices agreed today for later delivery) that this site can show.", b, "note");
      h("p", "These are advertised prices, not completed deals. Each is the median of the providers' own medians; weeks and terms with fewer than " + G.min_providers + " providers are left out. A median also moves when providers join or leave the list, and the latest week can still change. " + source("gpu_prices"), p, "note");
      var dt = h("details", null, p); h("summary", "Every week as a table", dt); var wt = h("table", null, h("div", null, dt, "scroll"), "nums"), cols = [];
      G.gpus.forEach(function (g) { cols.push([g, "on_demand", "on-demand"], [g, "spot", "spot"]); });
      var wb = head(wt, ["Week of"].concat(cols.map(function (k) { return [k[0].name, k[2]]; }))), weeks = {};
      cols.forEach(function (k) { k[0][k[1]].forEach(function (q) { weeks[q.week] = 1; }); });
      Object.keys(weeks).sort().reverse().forEach(function (w) { row(h("tr", null, wb), [[date(w)]].concat(cols.map(function (k) { var q = k[0][k[1]].filter(function (q) { return q.week === w; })[0]; return [q ? cents(q.value) : "–"]; }))); });
    }
    var mem = h("div", null, p, "half"), l = h("section", null, mem), r = h("section", null, mem), M2 = X.memory || []; mem.style.marginTop = "36px";
    h("h3", "DRAM (working memory) prices, US$ per chip or module", l);
    if (!M2.length) h("p", "Not yet fetched.", l);
    else {
      h("p", "Spot is for immediate purchase. Contract is what large buyers negotiate.", l, "sub");
      var mt = h("table", null, h("div", null, l, "scroll"), "nums"), mb = head(mt, ["Item", "Type", "Average", "Low to high", "As of"]); mt.style.marginTop = "12px";
      M2.forEach(function (i) { row(h("tr", null, mb), [[i.name.replace("graphics chip", "graphics memory chip")], [i.type], [cents(i.value)], [cents(i.low) + " to " + cents(i.high)], [date(i.date)]]); });
      h("p", "Gb is gigabits: eight 16Gb chips hold 16 gigabytes. Source: TrendForce, © TrendForce, all rights reserved.", l, "note");
    }
    h("h3", "Server memory (DDR5) price, US$ per GB", r);
    var sv = M2.filter(function (i) { return i.gb; })[0];
    if (!sv) h("p", "Not yet fetched.", r);
    else {
      var S = sv.history.map(function (q) { return { end: q.date, value: q.value / sv.gb }; }), s0 = S[0], s1 = last(S), sy = yearAgo(S, "end");
      h("p", "Spot price of a " + sv.gb + "GB DDR5 server module (RDIMM), divided by its " + sv.gb + " GB. " + cents(s1.value) + " per GB on " + date(s1.end) + (sy ? ", " + change(sy.value, s1.value) + " from a year earlier." : S.length > 1 ? ", " + change(s0.value, s1.value) + " since " + date(s0.end) + "." : "."), r, "sub");
      if (S.length > 1) {
        var ic = h("div", null, r, "chart"); ic.style.marginTop = "12px";
        zoomChart(ic, "memory", { name: "server memory price", y: "box", end: true }, function (z) {
          return lines(ic, [{ name: "DDR5", p: S }], cents, false, function (v) { return "$" + +v.toFixed(2); }, z,
            { label: "Server DDR5 spot price in US$ per GB by date", color: { DDR5: "var(--ink)" }, dense: true, tip: function (q) { return [[cents(q.value) + " per GB", date(q.end)]]; } });
        });
      } else h("p", "The chart starts when TrendForce posts its next price for this module. Earlier prices are for its members only.", r);
      h("p", "AI servers use this memory alongside the high-bandwidth memory (HBM) on the GPUs. HBM sells under private contracts, and no open, regularly updated price for it was found. Price per GB is calculated. Source: TrendForce, as of " + date(s1.end) + ".", r, "note");
    }
  }

  /* ---------- table, sources ---------- */
  // one group of measures at a time, so the columns stay wide enough to read; each group keeps its own sort
  var sorts = {};
  function numbers(key) {
    var groups = []; MEASURES.forEach(function (m) { if (groups.indexOf(m.group) < 0) groups.push(m.group); });
    var grp = groups.filter(function (g) { return g.toLowerCase() === key; })[0] || groups[0], ms = MEASURES.filter(function (m) { return m.group === grp; });
    var sort = sorts[grp] || { id: ms[0].id, up: !!ms[0].low };
    var p = h("div", null, view, "page"), top = h("div", null, p, "controls"); top.style.marginTop = 0; h("h2", "All the numbers", top);
    var btn = h("button", "Download CSV", top, "btn"); btn.type = "button";
    seg(p, "Measures shown", groups.map(function (g) { return [g, g]; }), grp, function (g) { location.hash = "numbers-" + g.toLowerCase(); });
    h("p", "Click a heading to sort, a lab for its page. Hover over or tap a figure for its details. The CSV has every measure.", p, "sub").style.maxWidth = "none";
    var t = h("table", null, h("div", null, p, "scroll"), "nums wide"), hr = h("tr", null, h("thead", null, t)); h("th", "Lab", hr);
    ms.forEach(function (m) { var th = h("th", null, hr), b = h("button", m.name, th), on = sort.id === m.id; b.type = "button"; b.id = "sort-" + m.id; h("span", m.unit, th, "u"); if (on) { th.setAttribute("aria-sort", sort.up ? "ascending" : "descending"); h("span", sort.up ? " \u2191" : " \u2193", b).setAttribute("aria-hidden", "true"); } b.onclick = function () { sorts[grp] = { id: m.id, up: sort.id === m.id ? !sort.up : !!m.low }; route(); }; });
    var tb = h("tbody", null, t), v = function (l) { var x = M[sort.id].get(l); return x ? x.v : null; };
    labs.slice().sort(function (a, b) { var x = v(a), y = v(b); return x == null ? 1 : y == null ? -1 : sort.up ? x - y : y - x; }).forEach(function (l) {
      var tr = h("tr", null, tb), td = h("td", null, tr); h("span", null, td, "sw").style.background = ink(l.id); link(short(l), "#lab-" + l.id, td);
      ms.forEach(function (m) { var x = m.get(l), c = h("td", x ? show(m, x) : m.none || "–", tr, (x ? "" : "dim") + (sort.id === m.id ? " on" : "")); if (x) hover(c, function (e) { showTip(e, short(l) + ", " + m.name, tipRows(m, x)); }); });
    });
    btn.onclick = function () {
      var q = function (s) { return '"' + String(s == null ? "" : s).replace(/"/g, '""') + '"'; }, out = ["lab,measure,unit,value,low,high,date,model,source"];
      labs.forEach(function (l) { MEASURES.forEach(function (m) { var x = m.get(l); if (x) out.push([l.name, m.name, m.unit, x.v, x.lo, x.hi, x.date || (D.sources[m.src] || {}).as_of, x.model, (D.sources[m.src] || {}).credit].map(q).join(",")); }); });
      var a = link("", URL.createObjectURL(new Blob([out.join("\n") + "\n"], { type: "text/csv" })), document.body);
      a.download = "ai-lab-monitor-" + D.generated_at.slice(0, 10) + ".csv"; a.click(); a.remove();
    };
  }
  var LICENSE = { "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/", "MIT": "https://github.com/BerriAI/litellm/blob/main/LICENSE" };
  var MARKET = { sec: "Capital expenditures (capex)", gpu_prices: "GPU rental prices", trendforce: "DRAM prices" };
  function usedFor(k) { return MARKET[k] || MEASURES.filter(function (m) { return m.src === k; }).map(function (m) { return m.name; }).join(", "); }
  function sources() {
    var p = h("div", null, view, "page"); h("h2", "Sources and definitions", p); var t = h("table", null, h("div", null, p, "scroll"), "words"), hr = h("tr", null, h("thead", null, t)); t.style.marginTop = "12px";
    ["Used for", "Source", "License", "As of", "Fetched", "Notes"].forEach(function (x) { h("th", x, hr); }); var tb = h("tbody", null, t);
    Object.keys(D.sources).forEach(function (k) { var s = D.sources[k], tr = h("tr", null, tb);
      h("td", usedFor(k), tr); if (!s) { h("td", "Not yet fetched", tr).colSpan = 5; return; } link(s.credit, s.url, h("td", null, tr)).rel = "noopener"; var lic = h("td", null, tr); if (LICENSE[s.license]) link(s.license, LICENSE[s.license], lic).rel = "noopener"; else lic.textContent = s.license; h("td", s.as_of ? date(s.as_of) : "–", tr, "nw"); h("td", date(s.fetched_at), tr, "nw"); h("td", s.notes, tr); });
    h("p", "Labs, packages, organizations and flagship models are listed in config/labs.json in the repository. Data is fetched by scheduled scripts in GitHub Actions; no AI agent collects or edits it. Models that Epoch lists without an organization, mostly from 2023 and earlier, are not attributed to any lab.", p, "note");
  }
  /* ---------- routing ---------- */
  var TABS = [["overview", "Overview"], ["capability", "Capability"], ["compare", "Compare"], ["spending", "Spending"], ["hardware", "Hardware"], ["numbers", "Table"], ["sources", "Sources"]], draws = [], lastHash = null;
  function chart(fn) { draws.push(fn); }
  function redraw() { draws.forEach(function (f) { f(); }); }
  function route() {
    var id = location.hash.slice(1) || "overview", y = scrollY, same = id === lastHash, act = document.activeElement && document.activeElement.id; lastHash = id;
    hideTip(); view.textContent = ""; draws = []; busy = false; if (!same) views = {};
    var tab = id.split("-")[0];
    if (tab === "lab" && byId[id.slice(4)]) lab(byId[id.slice(4)]);
    else if (tab === "capability") capability(); else if (tab === "compare") compare(id.slice(8)); else if (tab === "spending") spending(); else if (tab === "hardware") hardware();
    else if (tab === "numbers") numbers(id.slice(8)); else if (tab === "sources") sources(); else { tab = "overview"; overview(); }
    redraw();
    var nav = document.getElementById("tabs"); nav.textContent = "";
    TABS.forEach(function (t) { var a = link(t[1], "#" + t[0], nav); if (t[0] === tab || (tab === "lab" && t[0] === "overview")) a.setAttribute("aria-current", "page"); });
    document.title = (tab === "overview" ? "" : tab === "lab" ? byId[id.slice(4)].name + ", " : TABS.filter(function (t) { return t[0] === tab; })[0][1] + ", ") + "AI Lab Monitor";
    scrollTo(0, same ? y : 0); if (act && document.getElementById(act)) document.getElementById(act).focus({ preventScroll: true });
  }
  fetch("data/kpis.json", { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }).then(function (data) {
    D = data; BEATS = D.lead && D.lead.beats;
    labs = D.labs.slice().sort(function (a, b) { return ((b.eci || {}).value || 0) - ((a.eci || {}).value || 0); }); labs.forEach(function (l) { byId[l.id] = l; });
    var m = -1; D.eci_series.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : b.eci - a.eci; }).forEach(function (s) { if (s.eci > m) { m = s.eci; frontier.push({ t: T(s.date), v: s.eci, hi: s.ci_high, lab: s.lab, model: s.model }); } });
    document.getElementById("meta").textContent = "Updated " + date(D.generated_at);
    document.getElementById("foot").textContent = "Data: Epoch AI (CC BY 4.0), APEX-Agents by Mercor, Arena (CC BY 4.0), LiteLLM (MIT), OpenRouter (CC BY 4.0), SEC EDGAR, pypistats.org, npm, Hugging Face, Ramp AI Index (© Ramp Business Corporation), GetDeploying (CC BY 4.0), TrendForce (© TrendForce). Changes: best values per lab, sums, shares, intervals, months behind, probabilities and memory prices per GB are calculated from these sources.";
    Object.keys(D.sources).forEach(function (k) {
      var st = D.status[k], src = D.sources[k];
      if (!st || st.ok) return;
      var c = h("span", null, document.getElementById("status"), "chip"); h("i", null, c).style.background = src ? "var(--warning)" : "var(--critical)";
      h("span", (src ? "Stale: " : "Missing: ") + usedFor(k) + (src ? " (last updated " + date(st.last_success || src.fetched_at) + ")" : ""), c);
    });
    addEventListener("hashchange", route); route();
    var w = innerWidth, tm; addEventListener("resize", function () { if (innerWidth === w) return; w = innerWidth; clearTimeout(tm); tm = setTimeout(redraw, 120); });
  }).catch(function (e) { h("p", "Could not load data: " + e.message, view, "page"); });
})();
