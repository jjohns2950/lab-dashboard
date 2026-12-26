/* AI Lab Monitor: renders docs/data/kpis.json as views chosen by the address hash. Plain SVG, no dependencies. */
(function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg", DAY = 864e5, Z90 = 1.645;
  var SHORT = { google: "Google", mistral: "Mistral", alibaba: "Alibaba" };
  var D, BEATS, labs, byId = {}, frontier = [], view = document.getElementById("view"), tip = document.getElementById("tip");

  /* ===== settings: change these to swap benchmarks or the order of anything ===== */
  // the capability score behind the tiles, the Capability view and the lab pages is Epoch's index;
  // everything else on the site is a row in MEASURES, and these lists only name rows
  var TILE_ROWS = ["behind", "revenue", "price"];
  var DEFAULT_MEASURE = "eci";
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
    { id: "eci", group: "Capability", name: "Epoch Capabilities Index", unit: "index points", fmt: one, src: "epoch_benchmarks", settled: function (a, b) { return chance(a, b) >= 0.95; },
      about: "Epoch's overall score, combining results from many benchmarks. Lines show its 90% credible interval. The index has no true zero, so the axis does not start at one.",
      get: function (l) { var e = l.eci; return e && { v: e.value, lo: e.ci[0], hi: e.ci[1], date: e.date, model: e.model, more: e.access === "Limited access" ? "limited access: not open to the public" : "" }; } },
    { id: "behind", group: "Capability", name: "Time behind the frontier", unit: "months, calculated", fmt: months, zero: true, low: true, src: "epoch_benchmarks", settled: function (a, b) { return chance(a, b) >= 0.95; },
      about: "Calculated: how long ago any lab's model first matched this lab's best Epoch Capabilities Index score. Lines carry through Epoch's 90% interval for this lab's score.",
      get: behind },
    { id: "apex", group: "Capability", name: "APEX-Agents", unit: "tasks passed on one attempt", fmt: pct, max: 1, zero: true, src: "epoch_benchmarks",
      about: "Multi-step banking, consulting and law tasks. Mercor's scores, collected by Epoch and graded by a language model. Lines show a 90% interval, calculated from the published standard error.",
      get: function (l) { var a = l.apex_agents; return a && { v: a.value, lo: margin(a, -1), hi: margin(a, 1), date: a.date, model: a.model }; } },
    { id: "mirrorcode", group: "Capability", name: "MirrorCode", unit: "attempts that pass every test", fmt: pct, max: 1, zero: true, src: "epoch_benchmarks",
      about: "Rebuilds whole programs without seeing the source code; Epoch's own runs. Lines show a 90% interval, calculated from the published standard error.",
      get: function (l) { var a = l.mirrorcode; return a && { v: a.value, lo: margin(a, -1), hi: margin(a, 1), date: a.date, model: a.model }; } },
    { id: "releases", group: "Capability", name: "Notable releases, 12 months", unit: "models", fmt: whole, zero: true, src: "epoch_models",
      about: "Models that meet Epoch's notability criteria. A count of output, not of quality.", get: function (l) { return l.releases_12m && { v: l.releases_12m.value }; } },
    { id: "revenue", group: "Money and product", name: "Annualized revenue", unit: "US$", fmt: usd, zero: true, log: true, src: "epoch_companies", none: "part of a larger company",
      about: "Latest reported figure, not audited. Dates and definitions differ between labs, so hover for each.",
      get: function (l) { var r = l.revenue; return r && { v: r.value, date: r.date, more: r.type, url: r.source_url }; } },
    { id: "valuation", group: "Money and product", name: "Valuation", unit: "US$", fmt: usd, zero: true, log: true, src: "epoch_companies", none: "part of a larger company",
      about: "Post-money at the last closed round, or value at the IPO price for a listed lab. Rounds closed at different times.",
      get: function (l) { var r = l.valuation; return r && { v: r.value, date: r.date, more: r.kind, url: r.source_url }; } },
    { id: "funding", group: "Money and product", name: "Equity raised", unit: "US$, total to date", fmt: usd, zero: true, log: true, src: "epoch_companies", none: "part of a larger company",
      about: "Total to date, including IPO proceeds.", get: function (l) { return l.funding && { v: l.funding.value }; } },
    { id: "price", group: "Money and product", name: "Flagship output price", unit: "US$ per million tokens", fmt: price, zero: true, log: true, src: "prices",
      about: "List price of the lab's flagship model, which is not always its highest-scoring one. DeepSeek is at its peak rate; off-peak is half.",
      get: function (l) { return l.price && { v: l.price.output, model: l.price.key.replace(/^.*\//, ""), more: price(l.price.input) + " input" }; } },
    { id: "input", group: "Money and product", name: "Flagship maximum input", unit: "tokens per request", fmt: function (v) { return v >= 1e6 ? (v / 1e6).toFixed(2) + "M" : Math.round(v / 1e3) + "K"; }, zero: true, src: "prices",
      about: "A specification, not a result: seven of eight labs sit near 1M.", get: function (l) { return l.context && { v: l.context.value, model: l.context.model.replace(/^.*\//, "") }; } },
    { id: "compute", group: "Money and product", name: "AI compute in use", unit: "H100 equivalents, end of 2025", fmt: num, zero: true, src: "epoch_compute", none: "no estimate",
      about: "Epoch's estimates, not disclosures, in H100 equivalents: the number of Nvidia H100 chips that would do the same work. Lines show the 90% range; the upright tick is a year earlier.",
      get: function (l) { var c = l.compute; return c && { v: c.value, lo: c.range[0], hi: c.range[1], date: c.date, was: c.previous, wasDate: c.previous_date, est: true }; } },
    { id: "roles", group: "Money and product", name: "Open job postings", unit: "postings, calculated", fmt: whole, zero: true, src: "epoch_hiring", none: "not tracked",
      about: "Epoch tracks two of the eight labs and publishes counts seven days late.", get: function (l) { return l.open_roles && { v: l.open_roles.value, date: l.open_roles.date }; } },
    { id: "business", group: "Use", name: "Businesses paying", unit: "share of U.S. businesses on Ramp", fmt: pct, zero: true, src: "ramp", none: "not reported by Ramp",
      about: "Paid the lab in the month. Ramp customers only; a business can pay several labs. The upright tick is a year earlier.",
      get: function (l) { var p = l.paying_businesses; return p && { v: p.value, date: p.date, was: p.year_ago, wasDate: (p.date.slice(0, 4) - 1) + p.date.slice(4) }; } },
    { id: "arena", group: "Use", name: "User preference (Arena)", unit: "rating", fmt: whole, src: "arena",
      about: "How often people prefer the model's answers in blind pairs, with style control. Measures preference, not correctness. Lines show the published interval.",
      get: function (l) { var a = l.arena; return a && { v: a.value, lo: a.ci[0], hi: a.ci[1], date: a.date, model: a.model }; } },
    { id: "tokens", group: "Use", name: "OpenRouter token share", unit: "share of tokens, 30 days, calculated", fmt: pct, zero: true, src: "openrouter", none: "not in the daily top 50",
      about: "One marketplace, not the whole market, and it includes free models. Shares are minimums: only each day's top 50 models are named.",
      get: function (l) { var t = l.token_share; return t && { v: t.value, more: "most used: " + t.top.id }; } },
    { id: "sdk", group: "Use", name: "SDK downloads", unit: "downloads, last 7 days", fmt: num, zero: true, log: true, src: "downloads", none: "no official SDK",
      about: "Official PyPI and npm packages. Automated builds count as downloads, so this is not a count of users.",
      get: function (l) { return l.sdk_week && { v: l.sdk_week.value }; } },
    { id: "hf", group: "Use", name: "Open-weight downloads", unit: "downloads, last 30 days", fmt: num, zero: true, log: true, src: "huggingface", none: "no open-weight models",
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
  function rankText(m, l) {
    var rs = rows(m), me = rs.filter(function (r) { return r.lab === l; })[0];
    if (!me) return null;
    var up = 0, down = 0;
    rs.forEach(function (r) { if (r === me) return; var s = above(m, r, me); if (s > 0) up++; if (s < 0) down++; });
    var a = up + 1, b = rs.length - down;
    return (a === b ? String(a) : a + "–" + b) + " of " + rs.length;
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
  function scale(m, xs, useLog, a, b) {
    var lo = Infinity, hi = -Infinity;
    xs.forEach(function (x) { [x.v, x.lo, x.hi, useLog ? null : x.was].forEach(function (v) { if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }); });
    var f = function (v) { return v; }, ticks;
    if (useLog) { f = Math.log10; ticks = logTicks(lo, hi); lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]); }
    else {
      if (m.zero) lo = 0; if (m.max) hi = m.max;
      ticks = niceTicks(lo, hi, 5); var st = ticks[1] - ticks[0];
      if (!m.zero && ticks[0] > lo) ticks.unshift(+(ticks[0] - st).toPrecision(10));
      if (ticks[ticks.length - 1] < hi - 1e-9) ticks.push(+(ticks[ticks.length - 1] + st).toPrecision(10));
      lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);
    }
    var s = function (v) { return a + (f(v) - f(lo)) / (f(hi) - f(lo)) * (b - a); };
    s.ticks = ticks; return s;
  }
  function tickText(m, v) {
    if (m.id === "behind") return String(v);
    if (m.fmt === pct) return Math.round(v * 100) + "%";
    if (m.fmt === one) return String(v);
    if (m.id === "input" && v === 0) return "0";
    return m.fmt(v).replace(/\.00M$/, "M");
  }
  // what to print for a value: the top lab reads "Leader" where the others show months behind
  function show(m, x) { return x.text || m.fmt(x.v); }
  function tipRows(m, x) {
    return [[show(m, x), x.model || (x.est ? "median estimate" : "")], x.lo != null && [m.fmt(x.lo) + " to " + m.fmt(x.hi), x.est ? "90% range" : "interval"],
      x.was != null && [m.fmt(x.was), monthYear(x.wasDate)], x.more && ["", x.more], x.date && ["", date(x.date)]];
  }

  /* ---------- chart: one measure, labs in order, on a labeled axis ---------- */
  function barChart(box, m, useLog, hold) {
    box.textContent = "";
    if (!rows(m).length) { h("p", D.sources[m.src] ? "No data for any lab." : "Not yet fetched.", box); return; }
    var rs = rows(m), W = box.clientWidth || 700, narrow = W < 480, ml = narrow ? 82 : 100, mr = narrow ? 62 : 84, rh = hold || 44, H = rs.length * rh + 34;
    var x = scale(m, rs.map(function (r) { return r.x; }), useLog, ml, W - mr), bars = m.zero && !useLog && !rs.some(function (r) { return r.x.lo != null; });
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
      if (bars) el("rect", { x: x(0), y: y - 9, width: Math.max(1.5, x(q.v) - x(0)), height: 18, fill: c, opacity: stale ? 0.45 : 1 }, g);
      if (q.was != null && !(useLog && q.was <= 0)) el("line", { x1: x(q.was), x2: x(q.was), y1: y - 13, y2: y + 13, stroke: "var(--ink)", "stroke-width": 3, opacity: useLog ? 0 : 1 }, g);
      if (!bars) {
        if (q.lo != null) el("line", { x1: x(q.lo), x2: x(q.hi), y1: y, y2: y, stroke: c, "stroke-width": 4, opacity: 0.45 }, g);
        el("circle", { cx: x(q.v), cy: y, r: 7, fill: stale ? "var(--bg)" : c, stroke: c, "stroke-width": 2.5 }, g);
      }
      el("text", { x: W, y: y + 5, "text-anchor": "end", "class": "lab b" }, svg, show(m, q));
      el("rect", { x: ml, y: y - rh / 2, width: W - ml, height: rh, "class": "hit" }, g);
      hover(g, function (e) { showTip(e, r.lab.name, tipRows(m, q)); });
    });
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
      return tied.length ? "The top score is " + short(top.lab) + "'s, but the test does not clearly separate it from " + list(tied) + "." : short(top.lab) + " is clearly ahead on this test.";
    }
    var stale = rs.filter(function (r) { return old(r.x.date) && !r.x.est; });
    var tops = rs.filter(function (r) { return r.x.v === top.x.v; }), next = rs[tops.length], names = list(tops.map(function (r) { return short(r.lab); }));
    var s = names + (tops.length > 1 ? " tie for highest at " : " is highest at ") + m.fmt(top.x.v) + (next ? "; " + short(next.lab) + " follows at " + m.fmt(next.x.v) : "") + ".";
    if (stale.length) s += " Faded: more than six months old (" + stale.map(function (r) { return short(r.lab) + ", " + monthYear(r.x.date); }).join("; ") + ").";
    return s;
  }

  /* ---------- chart: two measures ---------- */
  function scatter(box, mx, my) {
    box.textContent = "";
    // price and maximum input belong to the flagship, so they are plotted against the flagship's own score, not the lab's best
    var flag = function (m, other) { return m.id === "eci" && (other.id === "price" || other.id === "input"); };
    var val = function (m, other, l) {
      if (!flag(m, other)) return m.get(l);
      var f = l.flagship_eci;
      return f && { v: f.value, lo: f.ci[0], hi: f.ci[1], model: f.model, date: f.date };
    };
    var ps = labs.map(function (l) { return { lab: l, x: val(mx, my, l), y: val(my, mx, l) }; }).filter(function (p) { return p.x && p.y; });
    if (ps.length < 2) { h("p", "Fewer than two labs report both.", box); return ""; }
    var W = box.clientWidth || 700, H = Math.min(460, Math.max(340, W * 0.55)), ml = 58, mr = 24, mt = 26, mb = 46;
    var strip = function (o) { return { v: o.v, lo: o.lo, hi: o.hi }; };
    var x = scale(mx, ps.map(function (p) { return strip(p.x); }), mx.log, ml, W - mr), y = scale(my, ps.map(function (p) { return strip(p.y); }), my.log, H - mb, mt);
    var svg = el("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "group", "aria-label": my.name + " against " + mx.name }, box);
    var tx = x.ticks; if (W < 480 && tx.length > 5) tx = tx.filter(function (_, i) { return i % 2 === 0; });
    tx.forEach(function (t) { el("line", { x1: x(t), x2: x(t), y1: mt, y2: H - mb, "class": "gl" }, svg); el("text", { x: x(t), y: H - mb + 18, "text-anchor": "middle", "class": "tick" }, svg, tickText(mx, t)); });
    y.ticks.forEach(function (t) { el("line", { x1: ml, x2: W - mr, y1: y(t), y2: y(t), "class": "gl" }, svg); el("text", { x: ml - 8, y: y(t) + 5, "text-anchor": "end", "class": "tick" }, svg, tickText(my, t)); });
    el("text", { x: 0, y: 12, "class": "b" }, svg, my.name + ", " + my.unit + (my.log ? " (log scale)" : ""));
    el("text", { x: W - mr, y: H - 6, "text-anchor": "end", "class": "b" }, svg, mx.name + ", " + mx.unit + (mx.log ? " (log scale)" : ""));
    var placed = ps.map(function (p) { return [x(p.x.v) - 9, y(p.y.v) - 9, x(p.x.v) + 9, y(p.y.v) + 9]; });
    ps.forEach(function (p) {
      var cx = x(p.x.v), cy = y(p.y.v), c = ink(p.lab.id), g = el("g", { tabindex: 0, role: "img", "aria-label": p.lab.name + ": " + mx.fmt(p.x.v) + ", " + my.fmt(p.y.v) }, svg);
      if (p.x.lo != null) el("line", { x1: x(p.x.lo), x2: x(p.x.hi), y1: cy, y2: cy, stroke: c, "stroke-width": 2, opacity: 0.5 }, g);
      if (p.y.lo != null) el("line", { x1: cx, x2: cx, y1: y(p.y.lo), y2: y(p.y.hi), stroke: c, "stroke-width": 2, opacity: 0.5 }, g);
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
    return ps.length + " labs report both" + (flag(mx, my) || flag(my, mx) ? ", and each score is for the same model as the " + (mx.id === "input" || my.id === "input" ? "input limit" : "price") : "") + ". That is too few points to support a trend line, so none is drawn.";
  }

  /* ---------- chart: capability over time ---------- */
  function best(id) { var s = [], m = -1; D.eci_series.filter(function (r) { return r.lab === id; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; }).forEach(function (r) { if (r.eci > m) { m = r.eci; s.push({ t: T(r.date), v: r.eci, lo: r.ci_low, hi: r.ci_high, model: r.model }); } }); return s; }
  function stepPts(s, t0, t1, k) {
    var pts = [], cur = null;
    s.forEach(function (p) { if (p.t > t0) { if (cur != null) { if (!pts.length) pts.push([t0, cur]); pts.push([p.t, cur]); } pts.push([p.t, p[k]]); } cur = p[k]; });
    if (cur != null) { if (!pts.length) pts.push([t0, cur]); pts.push([t1, cur]); }
    return pts;
  }
  function raceChart(box, picked, from, tall, ribbon) {
    box.textContent = "";
    picked = picked.filter(function (id) { return byId[id] && byId[id].eci; });
    if (!frontier.length) { h("p", "Not yet fetched.", box); return; }
    var W = box.clientWidth || 800, narrow = W < 520, H = tall, ml = 38, mr = narrow ? 112 : 124, mt = 26, mb = ribbon ? 66 : 26, t0 = T(from), t1 = T(D.generated_at);
    var pts = D.eci_series.filter(function (r) { return T(r.date) >= t0; }), front = stepPts(frontier, t0, t1, "v");
    var lo = Math.min.apply(null, pts.map(function (r) { return r.eci; })), hi = Math.max.apply(null, picked.map(function (id) { var b = best(id); return b[b.length - 1].hi; }).concat([frontier[frontier.length - 1].hi]));
    lo = Math.max(lo, front[0][1] - 40); var ticks = niceTicks(lo, hi, 6); lo = Math.min(lo, ticks[0]) - 1;
    var sx = function (t) { return ml + (t - t0) / (t1 - t0) * (W - ml - mr); }, sy = function (v) { return mt + (hi - v) / (hi - lo) * (H - mt - mb); };
    var svg = el("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Epoch Capabilities Index over time" }, box);
    el("text", { x: 0, y: 11, "class": "tick" }, svg, "Epoch Capabilities Index");
    ticks.forEach(function (v) { el("line", { x1: ml, x2: W - mr, y1: sy(v), y2: sy(v), "class": "gl" }, svg); el("text", { x: 0, y: sy(v) + 5, "class": "tick" }, svg, v); });
    var span = (t1 - t0) / DAY / 365, d = new Date(t0), yb = H - mb;
    for (; d.getTime() < t1; d.setUTCMonth(d.getUTCMonth() + (span > 2.2 ? 12 : narrow ? 6 : 3))) {
      el("line", { x1: sx(d), x2: sx(d), y1: yb, y2: yb + 5, "class": "ax" }, svg);
      if (sx(d) < W - mr - 20) el("text", { x: sx(d), y: yb + 19, "class": "tick" }, svg, span > 2.2 ? d.getUTCFullYear() : d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }) + (d.getUTCMonth() === 0 || d.getTime() === t0 ? " " + d.getUTCFullYear() : ""));
    }
    var path = function (p) { return p.map(function (q, i) { return (i ? "L" : "M") + sx(q[0]).toFixed(1) + "," + sy(q[1]).toFixed(1); }).join(""); };
    el("path", { d: path(front), fill: "none", stroke: "var(--band)", "stroke-width": 11, "stroke-linejoin": "round" }, svg);
    var vis = pts.filter(function (r) { return r.eci >= lo; });
    vis.forEach(function (r) { if (picked.indexOf(r.lab) < 0) el("circle", { cx: sx(T(r.date)), cy: sy(r.eci), r: 3, fill: "var(--mute)" }, svg); });
    var ends = [];
    picked.forEach(function (id, i) {
      var s = best(id), last = s[s.length - 1];
      if (picked.length === 1) { var up = stepPts(s, t0, t1, "hi"), dn = stepPts(s, t0, t1, "lo").reverse(); el("path", { d: path(up) + path(dn).replace("M", "L") + "Z", fill: ink(id), opacity: 0.14 }, svg); }
      el("path", { d: path(stepPts(s, t0, t1, "v")), fill: "none", stroke: ink(id), "stroke-width": 2.5, "stroke-linejoin": "round", "stroke-dasharray": i === 1 ? "8 4" : i === 2 ? "2 4" : "none" }, svg);
      vis.forEach(function (r) { if (r.lab === id) el("circle", { cx: sx(T(r.date)), cy: sy(r.eci), r: 4, fill: ink(id), stroke: "var(--bg)", "stroke-width": 1.5 }, svg); });
      ends.push({ id: id, name: short(byId[id]) + " " + one(last.v), at: sy(last.v) });
    });
    if (!picked.some(function (id) { return id === frontier[frontier.length - 1].lab; })) ends.push({ name: "Frontier " + one(frontier[frontier.length - 1].v), at: sy(frontier[frontier.length - 1].v) });
    ends.sort(function (a, b) { return a.at - b.at; }); var y = -99;
    ends.forEach(function (e) { y = Math.max(e.at, y + 19); el("path", { d: "M" + (W - mr + 2) + "," + e.at + "L" + (W - mr + 10) + "," + y, stroke: e.id ? ink(e.id) : "var(--mute)", "stroke-width": 2 }, svg); el("text", { x: W - mr + 14, y: y + 5, "class": "b" }, svg, e.name); });
    if (ribbon) {
      var ry = H - 30, runs = [];
      frontier.forEach(function (f) { var r = runs[runs.length - 1]; if (r && r.lab === f.lab) return; if (r) r.end = f.t; runs.push({ lab: f.lab, t: f.t, end: t1 }); });
      runs.forEach(function (r) {
        if (r.end <= t0) return; var a = sx(Math.max(t0, r.t)), b = sx(r.end), w = Math.max(1.5, b - a - 1.5), nm = short(byId[r.lab]);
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
      showTip(e, short(byId[n.lab]) + ", " + date(n.date), [[one(n.eci), n.model], [one(n.ci_low) + " to " + one(n.ci_high), "90% interval"]]);
    });
    hit.addEventListener("pointerleave", function () { ring.setAttribute("visibility", "hidden"); });
  }

  /* ---------- views ---------- */
  function overview() {
    h("p", "The large number is each lab's best score on the Epoch Capabilities Index, which combines results from many AI benchmarks. Higher is better. It is not a percentage: for scale, Claude 3.5 Sonnet (June 2024) is set at 130 and GPT-5 (August 2025) at 150.", view, "intro");
    var g = h("section", null, view, "tiles"), t0 = T("2025-01-01"), t1 = T(D.generated_at), W = 300, H = 52, lo = 118, hi = 180;
    var pth = function (p) { return p.map(function (q, i) { return (i ? "L" : "M") + ((q[0] - t0) / (t1 - t0) * W).toFixed(1) + "," + Math.max(1, Math.min(H, (hi - q[1]) / (hi - lo) * H)).toFixed(1); }).join(""); };
    var front = stepPts(frontier, t0, t1, "v");
    labs.forEach(function (l) {
      var a = link(null, "#lab-" + l.id, g, "tile"), e = l.eci; a.style.background = fill(l.id);
      h("h2", short(l), a); var sc = h("div", null, a, "score"); h("div", e ? whole(e.value) : "–", sc, "big"); h("span", "Capability score", sc);
      var dl = h("dl", null, a);
      TILE_ROWS.forEach(function (id) {
        var m = M[id], x = m.get(l); h("dt", { behind: x && x.text ? "Position" : "Time behind", revenue: "Yearly revenue", price: "Price, 1M tokens" }[id] || m.name, dl).textContent += x && old(x.date) && m.src !== "epoch_benchmarks" ? ", " + monthYear(x.date) : "";
        h("dd", x ? show(m, x) : "n/a", dl);
      });
      h("p", e ? e.model + (e.access === "Limited access" ? " (limited access)" : "") + ", 90% range " + whole(e.ci[0]) + "–" + whole(e.ci[1]) : "No score yet", a);
      if (!e) return;
      var s = stepPts(best(l.id), t0, t1, "v"), svg = el("svg", { viewBox: "0 0 " + W + " " + H, preserveAspectRatio: "none", "aria-hidden": "true" }, a);
      el("path", { d: pth(front) + pth(s.slice().reverse()).replace("M", "L") + "Z", fill: "#111", opacity: 0.16 }, svg);
      el("path", { d: pth(s), fill: "none", stroke: "#111", "stroke-width": 2.5, "vector-effect": "non-scaling-stroke" }, svg);
    });
    var p = h("div", null, view, "page"), two = h("div", null, p, "two"), a = h("section", null, two), b = h("section", null, two);
    h("h2", "How far behind is each lab?", a);
    h("p", finding(M.eci) + " The chart shows how long ago any lab first reached the same score.", a, "sub");
    var c = h("div", null, a, "chart"); c.style.marginTop = "14px"; chart(function () { barChart(c, M.behind, false, 32); });
    h("p", "Months, calculated from Epoch's index; lines carry through its 90% interval. Labs can tie because the top score moves in steps.", a, "note");
    h("h2", "Latest models and their scores", b);
    var ul = h("ul", null, b, "feed"), cut = t1 - 30 * DAY, bests = {}; labs.forEach(function (l) { best(l.id).forEach(function (s) { bests[l.id + s.model] = 1; }); });
    var fr = {}; frontier.forEach(function (f) { fr[f.lab + f.model] = 1; });
    D.eci_series.filter(function (r) { return T(r.date) >= cut; }).sort(function (x, y) { return x.date < y.date ? 1 : x.date > y.date ? -1 : y.eci - x.eci; }).slice(0, 7).forEach(function (r) {
      var li = h("li", null, ul), k = r.lab + r.model; h("time", day(r.date, { month: "short", day: "numeric" }), li);
      var s = h("span", null, li); h("span", null, s, "sw").style.background = ink(r.lab); link(r.model, "#lab-" + r.lab, s); h("span", fr[k] ? " new top score" : bests[k] ? " its lab's best" : "", s, "dim"); h("b", one(r.eci), li);
    });
    h("p", "Click a tile for that lab's page. The 90% range is where Epoch's model puts the score with 90% probability. Time behind is how long ago any lab first matched the score. The line is the lab's best score since January 2025, and the shaded wedge is the gap to the best score by any lab. Revenue is annualized, reported and not audited; n/a means the lab is part of a larger company. Price is US$ per million output tokens for the lab's flagship model. " + TILE_ROWS.map(function (id) { return M[id].src; }).concat("epoch_benchmarks").filter(function (k, i, a) { return a.indexOf(k) === i; }).map(source).join(" "), p, "note");
  }

  var pickedRace = ["openai", "anthropic", "google"], since = "2025-01-01";
  function capability() {
    var p = h("div", null, view, "page"), two = h("div", null, p, "two"), a = h("section", null, two), b = h("section", null, two);
    h("h2", "Who is ahead, and by how much?", a);
    h("p", "Every dot is a model Epoch has scored. The gray band is the best score by any lab. Pick up to three labs to trace.", a, "sub");
    var ctl = h("div", null, a, "controls");
    seg(ctl, "Time range", [["2023-02-01", "Since 2023"], ["2025-01-01", "Since 2025"], ["2026-01-01", "2026"]], since, function (v) { since = v; route(); });
    var pick = h("div", null, ctl, "pick");
    labs.forEach(function (l) {
      var x = h("button", null, pick); x.type = "button"; x.setAttribute("aria-pressed", String(pickedRace.indexOf(l.id) >= 0)); dot(x, l.id); h("span", short(l), x);
      x.onclick = function () { var i = pickedRace.indexOf(l.id); if (i >= 0) { if (pickedRace.length > 1) pickedRace.splice(i, 1); } else { pickedRace.push(l.id); if (pickedRace.length > 3) pickedRace.shift(); } route(); };
    });
    var c = h("div", null, a, "chart"); chart(function () { raceChart(c, pickedRace, since, 470, true); });
    h("h2", "Is the order settled?", b); h("p", finding(M.eci), b, "sub");
    var d = h("div", null, b, "chart"); d.style.marginTop = "14px"; chart(function () { barChart(d, M.eci, false, 38); });
    var close = [], es = rows(M.eci);
    es.forEach(function (r, i) { es.slice(i + 1).forEach(function (q) { var pr = chance(r.lab.id, q.lab.id); if (pr != null && pr < 0.95) close.push([r, q, pr]); }); });
    if (close.length) {
      h("h3", "Too close to call: chance of being ahead", b).style.marginTop = "18px"; var ul = h("ul", null, b, "feed");
      close.forEach(function (z) { var li = h("li", null, ul); li.style.gridTemplateColumns = "minmax(0,1fr) auto"; h("span", short(z[0].lab) + " ahead of " + short(z[1].lab), li); h("b", prob(z[2]), li); });
    }
    if (BEATS) h("p", "Chances are calculated from Epoch's " + D.lead.draws + " joint draws of every model's score: the share of draws in which one lab's best model, whichever model that is, beats the other lab's. Two intervals can overlap while the order is still clear, because errors are shared between models. Every other pair is above 95%. " + source("epoch_benchmarks"), b, "note");
  }

  var useLog = {}, against = "";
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
    s2.onchange = function () { against = s2.value; route(); };
    var other = against && against !== m.id ? M[against] : null;
    if (m.log && !other) seg(ctl, "Scale", [[false, "Linear"], [true, "Log"]], !!useLog[m.id], function (v) { useLog[m.id] = v; route(); });
    if (!other) { h("p", finding(m), main, "finding"); h("p", m.unit.charAt(0).toUpperCase() + m.unit.slice(1) + (useLog[m.id] ? " (log scale: each gridline is a multiple of the last)" : ""), main, "unit"); }
    var c = h("div", null, main, "chart"), n = h("p", "", main, "note"); c.style.marginTop = "16px";
    if (other) chart(function () { n.textContent = scatter(c, other, m) + " " + source(m.src) + " " + source(other.src); });
    else {
      chart(function () { barChart(c, m, !!useLog[m.id]); });
      var miss = labs.filter(function (l) { var x = m.get(l); return !x || x.v == null; }).map(short);
      n.textContent = (miss.length ? "Not shown: " + list(miss) + " (" + (m.none || "no data") + "). " : "") + source(m.src);
    }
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
    var c = h("div", null, a, "chart"); c.style.marginTop = "10px"; chart(function () { raceChart(c, o ? [l.id, o.id] : [l.id], "2025-01-01", 320); });
    h("p", (o ? "" : "Shading is the 90% interval of the lab's best model. ") + "The gray band is the best score by any lab; gray dots are other labs' models.", a, "note");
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
      if (o) h("td", y ? show(m, y) : m.none || "–", tr, y ? "" : "dim"); else h("td", x ? rankText(m, l) : "–", tr, "dim nw");
    });
    h("p", (o ? "" : "Rank 1 is the highest value, or the shortest time behind. A span such as 1–3 means a tie, or that the measure cannot settle the order. ") + "Linked figures open their source.", b, "note");
    var par = D.sec.filter(function (s) { return s.company === PARENT[l.id]; })[0], r4 = par && last(shares(par));
    if (r4) { var q = h("p", null, b, "sub"); q.appendChild(document.createTextNode(par.company + ", " + par.role.charAt(0).toLowerCase() + par.role.slice(1) + ", put " + Math.round(r4.value * 100) + "% of its operating cash flow into capital spending over the last four quarters. ")); link("See spending", "#spending", q); }
  }

  /* ---------- spending ---------- */
  var COMPANY = { Alphabet: "google", Meta: "meta", Microsoft: "openai", Amazon: "anthropic" };
  function lines(box, series, f, ref, tf) {
    box.textContent = "";
    if (!series.length) { h("p", "No valid figures for the latest quarter.", box); return; }
    var W = box.clientWidth || 560, H = 380, ml = 44, mr = 118, mt = 10, mb = 28, all = []; series.forEach(function (s) { s.p.forEach(function (q) { all.push(q); }); });
    var t0 = Math.min.apply(null, all.map(function (q) { return T(q.end); })), t1 = Math.max.apply(null, all.map(function (q) { return T(q.end); })), hi = Math.max.apply(null, all.map(function (q) { return q.value; }).concat(ref ? [1] : []));
    var tk = niceTicks(0, hi, 5); if (tk[tk.length - 1] < hi) tk.push(tk[tk.length - 1] + tk[1]); hi = tk[tk.length - 1];
    var sx = function (d) { return ml + (T(d) - t0) / (t1 - t0) * (W - ml - mr); }, sy = function (v) { return mt + (hi - v) / hi * (H - mt - mb); };
    var svg = el("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "group", "aria-label": "Lines by company" }, box);
    tk.forEach(function (v) { el("line", { x1: ml, x2: W - mr, y1: sy(v), y2: sy(v), "class": v ? "gl" : "ax" }, svg); el("text", { x: 0, y: sy(v) + 5, "class": "tick" }, svg, tf(v)); });
    if (ref) { el("line", { x1: ml, x2: W - mr, y1: sy(1), y2: sy(1), stroke: "var(--ink-2)", "stroke-width": 1.5, "stroke-dasharray": "6 4" }, svg); el("text", { x: ml + 4, y: sy(1) - 7, "class": "tick halo" }, svg, W < 480 ? "All cash flow" : "All operating cash flow"); }
    var qs = series[0].p.map(function (q) { return q.end; }); qs.forEach(function (d, i) { if ((qs.length - 1 - i) % (W < 480 || qs.length > 6 ? 2 : 1) === 0) el("text", { x: sx(d), y: H - 6, "text-anchor": "middle", "class": "tick" }, svg, day(d, { month: "short", year: "2-digit" }).replace(" ", " ’")); });
    var y = -99;
    series.slice().sort(function (a, b) { return b.p[b.p.length - 1].value - a.p[a.p.length - 1].value; }).forEach(function (s) {
      var c = COMPANY[s.name] ? ink(COMPANY[s.name]) : "var(--ink)", L = s.p[s.p.length - 1];
      el("path", { d: s.p.map(function (q, i) { return (i ? "L" : "M") + sx(q.end) + "," + sy(q.value); }).join(""), fill: "none", stroke: c, "stroke-width": 2.5 }, svg);
      s.p.forEach(function (q) { el("circle", { cx: sx(q.end), cy: sy(q.value), r: 4, fill: c, stroke: "var(--bg)", "stroke-width": 1.5 }, svg);
        var z = el("circle", { cx: sx(q.end), cy: sy(q.value), r: 13, "class": "hit", tabindex: 0, role: "img", "aria-label": s.name + ", " + date(q.end) + ": " + f(q.value) }, svg);
        hover(z, function (e) { showTip(e, s.name, [[f(q.value), "to " + date(q.end)], q.method && ["", q.method === "calculated" ? "calculated from year-to-date filings" : "reported"]]); }); });
      y = Math.max(sy(L.value), y + 18); el("text", { x: sx(L.end) + 12, y: y + 5, "class": "b" }, svg, s.name + " " + f(L.value));
    });
  }
  // trailing four-quarter shares, or none if the company's latest quarter has no valid share
  function shares(c) {
    var t = c.capex_ratio.trailing_4q, q = c.capex.quarters;
    return t.length && q.length && t[t.length - 1].end === q[q.length - 1].end ? t : [];
  }
  function last(p) { return p[p.length - 1]; }
  function spending() {
    var p = h("div", null, view, "page"); h("h2", "Capital spending behind the labs", p);
    if (!D.sec.length) { h("p", "Not yet fetched.", p); return; }
    var sr = D.sec.map(function (c) { return { name: c.company, p: shares(c) }; }).filter(function (c) { return c.p.length; }), top = sr.slice().sort(function (a, b) { return last(b.p).value - last(a.p).value; })[0];
    if (top) {
      var now = last(top.p), was = top.p.filter(function (q) { var d = (T(now.end) - T(q.end)) / DAY; return d > 350 && d < 380; })[0], w = function (v) { return Math.round(v * 100) + "%"; };
      h("p", top.name + " spent " + w(now.value) + " of the cash its business generated on capital projects over the last four quarters" + (was ? ", compared with " + w(was.value) + " a year earlier" : "") + ".", p, "finding");
    }
    var half = h("div", null, p, "half"), a = h("section", null, half), b = h("section", null, half); half.style.marginTop = "20px";
    h("h3", "Share of operating cash flow, trailing four quarters", a); var c = h("div", null, a, "chart"); c.style.marginTop = "12px";
    chart(function () { lines(c, sr, function (v) { return Math.round(v * 100) + "%"; }, true, function (v) { return Math.round(v * 100) + "%"; }); });
    h("h3", "Capital spending per quarter, US$ billions", b); var d = h("div", null, b, "chart"); d.style.marginTop = "12px";
    chart(function () { lines(d, D.sec.map(function (s) { return { name: s.company, p: s.capex.quarters }; }).filter(function (s) { return s.p.length; }), function (v) { return "$" + (v / 1e9).toFixed(1) + "B"; }, false, function (v) { return "$" + v / 1e9 + "B"; }); });
    h("p", D.sec.map(function (s) { return s.company + ": " + s.role.charAt(0).toLowerCase() + s.role.slice(1); }).join(". ") + ". Covers all capital spending, not only AI, and leaves out assets acquired through leases. Shares are calculated. " + source("sec"), p, "note");
    var dt = h("details", null, p); h("summary", "Every quarter as a table", dt); var t = h("table", null, h("div", null, dt, "scroll"), "nums"), hr = h("tr", null, h("thead", null, t));
    ["Company", "Quarter ending", "Revenue", "Capital spending", "Method", "Operating cash flow", "Method", "Share, quarter (calculated)", "Share, four quarters (calculated)", "SEC tag"].forEach(function (x) { h("th", x, hr); }); var tb = h("tbody", null, t), bn = function (q) { return q ? "$" + (q.value / 1e9).toFixed(1) + "B" : "–"; };
    D.sec.forEach(function (s) { s.capex.quarters.slice().reverse().forEach(function (q) { var at = function (o) { return o.filter(function (z) { return z.end === q.end; })[0]; }, tr = h("tr", null, tb), r = at(s.capex_ratio.trailing_4q), o = at(s.operating_cash_flow.quarters), r1 = at(s.capex_ratio.quarters);
      [s.company, date(q.end), bn(at(s.revenue.quarters)), bn(q), q.method, bn(o), o ? o.method : "–", r1 ? pct(r1.value) : "–", r ? pct(r.value) : "–", s.capex.tag || "–"].forEach(function (v) { h("td", v, tr); }); }); });
  }

  /* ---------- table, sources ---------- */
  var sort = { id: "eci", up: false };
  function numbers() {
    var p = h("div", null, view, "page"), top = h("div", null, p, "controls"); top.style.marginTop = 0; h("h2", "All the numbers", top);
    var btn = h("button", "Download CSV", top, "btn"); btn.type = "button";
    h("p", "Click a heading to sort, a lab for its page. Hover a figure for its model and date.", p, "sub");
    var t = h("table", null, h("div", null, p, "scroll"), "nums"), hr = h("tr", null, h("thead", null, t)); h("th", "Lab", hr); t.style.marginTop = "10px";
    MEASURES.forEach(function (m) { var th = h("th", null, hr), b = h("button", m.name, th); b.type = "button"; h("span", m.unit, th, "u"); if (sort.id === m.id) th.setAttribute("aria-sort", sort.up ? "ascending" : "descending"); b.onclick = function () { sort = { id: m.id, up: sort.id === m.id ? !sort.up : !!m.low }; route(); }; });
    var tb = h("tbody", null, t), v = function (l) { var x = M[sort.id].get(l); return x ? x.v : null; };
    labs.slice().sort(function (a, b) { var x = v(a), y = v(b); return x == null ? 1 : y == null ? -1 : sort.up ? x - y : y - x; }).forEach(function (l) {
      var tr = h("tr", null, tb), td = h("td", null, tr); h("span", null, td, "sw").style.background = ink(l.id); link(short(l), "#lab-" + l.id, td);
      MEASURES.forEach(function (m) { var x = m.get(l), c = h("td", x ? show(m, x) : "–", tr, x ? "" : "dim"); if (x) hover(c, function (e) { showTip(e, short(l) + ", " + m.name, tipRows(m, x)); }); });
    });
    btn.onclick = function () {
      var q = function (s) { return '"' + String(s == null ? "" : s).replace(/"/g, '""') + '"'; }, out = ["lab,measure,unit,value,low,high,date,model,source"];
      labs.forEach(function (l) { MEASURES.forEach(function (m) { var x = m.get(l); if (x) out.push([l.name, m.name, m.unit, x.v, x.lo, x.hi, x.date || (D.sources[m.src] || {}).as_of, x.model, (D.sources[m.src] || {}).credit].map(q).join(",")); }); });
      var a = link("", URL.createObjectURL(new Blob([out.join("\n") + "\n"], { type: "text/csv" })), document.body);
      a.download = "ai-lab-monitor-" + D.generated_at.slice(0, 10) + ".csv"; a.click(); a.remove();
    };
  }
  var LICENSE = { "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0/", "MIT": "https://github.com/BerriAI/litellm/blob/main/LICENSE" };
  function usedFor(k) { return k === "sec" ? "Capital spending" : MEASURES.filter(function (m) { return m.src === k; }).map(function (m) { return m.name; }).join(", "); }
  function sources() {
    var p = h("div", null, view, "page"); h("h2", "Sources and definitions", p); var t = h("table", null, h("div", null, p, "scroll"), "words"), hr = h("tr", null, h("thead", null, t)); t.style.marginTop = "12px";
    ["Used for", "Source", "License", "As of", "Fetched", "Notes"].forEach(function (x) { h("th", x, hr); }); var tb = h("tbody", null, t);
    Object.keys(D.sources).forEach(function (k) { var s = D.sources[k], tr = h("tr", null, tb);
      h("td", usedFor(k), tr); if (!s) { h("td", "Not yet fetched", tr).colSpan = 5; return; } link(s.credit, s.url, h("td", null, tr)).rel = "noopener"; var lic = h("td", null, tr); if (LICENSE[s.license]) link(s.license, LICENSE[s.license], lic).rel = "noopener"; else lic.textContent = s.license; h("td", s.as_of ? date(s.as_of) : "–", tr, "nw"); h("td", date(s.fetched_at), tr, "nw"); h("td", s.notes, tr); });
    h("p", "Labs, packages, organizations and flagship models are listed in config/labs.json in the repository. Data is fetched by scheduled scripts in GitHub Actions; no AI agent collects or edits it. Models that Epoch lists without an organization, mostly from 2023 and earlier, are not attributed to any lab.", p, "note");
  }
  /* ---------- routing ---------- */
  var TABS = [["overview", "Overview"], ["capability", "Capability"], ["compare", "Compare"], ["spending", "Spending"], ["numbers", "Table"], ["sources", "Sources"]], draws = [], lastHash = null;
  function chart(fn) { draws.push(fn); }
  function route() {
    var id = location.hash.slice(1) || "overview", y = scrollY, same = id === lastHash, act = document.activeElement && document.activeElement.id; lastHash = id;
    hideTip(); view.textContent = ""; draws = [];
    var tab = id.split("-")[0];
    if (tab === "lab" && byId[id.slice(4)]) lab(byId[id.slice(4)]);
    else if (tab === "capability") capability(); else if (tab === "compare") compare(id.slice(8)); else if (tab === "spending") spending();
    else if (tab === "numbers") numbers(); else if (tab === "sources") sources(); else { tab = "overview"; overview(); }
    draws.forEach(function (f) { f(); });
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
    document.getElementById("foot").textContent = "Data: Epoch AI (CC BY 4.0), APEX-Agents by Mercor, Arena (CC BY 4.0), LiteLLM (MIT), OpenRouter (CC BY 4.0), SEC EDGAR, pypistats.org, npm, Hugging Face, Ramp AI Index (© Ramp Business Corporation). Changes: best values per lab, sums, shares, intervals, months behind and probabilities are calculated from these sources.";
    Object.keys(D.sources).forEach(function (k) {
      var st = D.status[k], src = D.sources[k];
      if (!st || st.ok) return;
      var c = h("span", null, document.getElementById("status"), "chip"); h("i", null, c).style.background = src ? "var(--warning)" : "var(--critical)";
      h("span", (src ? "Stale: " : "Missing: ") + usedFor(k) + (src ? " (last updated " + date(st.last_success || src.fetched_at) + ")" : ""), c);
    });
    addEventListener("hashchange", route); route();
    var w = innerWidth, tm; addEventListener("resize", function () { if (innerWidth === w) return; w = innerWidth; clearTimeout(tm); tm = setTimeout(function () { draws.forEach(function (f) { f(); }); }, 120); });
  }).catch(function (e) { h("p", "Could not load data: " + e.message, view, "page"); });
})();
