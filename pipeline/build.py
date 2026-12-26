"""Merge the per-source files into docs/data/kpis.json and append today's values to the history file."""
import csv
import datetime as dt
import json

from .common import HISTORY_DIR, SITE_DATA, SOURCES_DIR, load_config, now_iso, today, write_json

HISTORY_FIELDS = ["date", "lab", "kpi", "value"]


def _load(name):
    try:
        return json.loads((SOURCES_DIR / f"{name}.json").read_text())
    except FileNotFoundError:
        return None


def _best(rows, key, date_key=None):
    """Best row per lab. Exact ties are kept: the model label lists every tied model, newest first."""
    top = {}
    for r in rows:
        if r.get(key) is None:
            continue
        cur = top.get(r["lab"])
        if cur is None or r[key] > cur[0][key]:
            top[r["lab"]] = [r]
        elif r[key] == cur[0][key]:
            cur.append(r)
    best = {}
    for lab, tied in top.items():
        if date_key:
            tied = sorted(tied, key=lambda r: r.get(date_key) or "", reverse=True)
        row = dict(tied[0])
        if len(tied) > 1:
            names = []
            for r in tied:
                if r["model"] not in names:
                    names.append(r["model"])
            row["model"] = " = ".join(names)
            row["tied"] = len(names)
        best[lab] = row
    return best


def build_table(cfg, src):
    labs = {lab["id"]: {"id": lab["id"], "name": lab["name"]} for lab in cfg["labs"]}

    bench = src.get("epoch_benchmarks")
    if bench:
        for lab, r in _best(bench["eci"], "eci", "date").items():
            labs[lab]["eci"] = {"value": r["eci"], "model": r["model"], "ci": [r["ci_low"], r["ci_high"]], "date": r["date"],
                                "access": r.get("access")}
        # the index score of the model whose price is shown, which is not always the lab's best model
        for lab in cfg["labs"]:
            for r in bench["eci"]:
                if r["lab"] == lab["id"] and r["model"] == lab["flagship_eci_name"]:
                    labs[lab["id"]]["flagship_eci"] = {"value": r["eci"], "model": r["model"], "ci": [r["ci_low"], r["ci_high"]], "date": r["date"]}
        for key, b in bench["benchmarks"].items():
            for lab, r in _best(b["rows"], "score", "release_date").items():
                labs[lab][key] = {"value": r["score"], "model": r["model"], "date": r["release_date"], "stderr": r["stderr"]}

    arena = src.get("arena")
    if arena:
        for lab, r in _best(arena["rows"], "rating", "date").items():
            labs[lab]["arena"] = {"value": r["rating"], "rank": r["rank"], "model": r["model"],
                                  "ci": [r["rating_lower"], r["rating_upper"]], "date": r["date"]}

    models = src.get("epoch_models")
    if models:
        cutoff = (today() - dt.timedelta(days=365)).isoformat()
        for lab in labs.values():
            recent = [r for r in models["releases"] if r["lab"] == lab["id"] and r["date"] >= cutoff]
            lab["releases_12m"] = {"value": len(recent),
                                   "models": [r["model"] for r in sorted(recent, key=lambda r: r["date"], reverse=True)]}

    prices = src.get("prices")
    if prices:
        for r in prices["rows"]:
            if r.get("key"):
                labs[r["lab"]]["price"] = {"input": r["input_per_m"], "output": r["output_per_m"],
                                           "key": r["key"], "provider": r["provider"]}
                if r.get("context_tokens"):
                    labs[r["lab"]]["context"] = {"value": r["context_tokens"], "model": r["key"]}

    dl = src.get("downloads")
    if dl:
        for r in dl["rows"]:
            total = (r["pypi_week"] or 0) + (r["npm_week"] or 0)
            if r["pypi_week"] is None and r["npm_week"] is None:
                continue
            labs[r["lab"]]["sdk_week"] = {"value": total, "pypi": r["pypi"], "npm": r["npm"]}

    hf = src.get("huggingface")
    if hf:
        for r in hf["rows"]:
            if r.get("downloads_30d") is not None:
                labs[r["lab"]]["hf_30d"] = {"value": r["downloads_30d"], "models": r["models"],
                                            "likes": r["likes"], "orgs": r["orgs"], "top": r["top_model"]}

    router = src.get("openrouter")
    if router:
        for r in router["rows"]:
            if r.get("share") is not None:
                labs[r["lab"]]["token_share"] = {"value": r["share"], "tokens": r["tokens_30d"], "method": "calculated",
                                                 "days": r["days_in_top50"], "window": router["days"], "top": r["top_model"]}

    ramp = src.get("ramp")
    if ramp:
        frac = lambda pct: None if pct is None else round(pct / 100, 6)
        for r in ramp["rows"]:
            if r["share_pct"] is not None:
                labs[r["lab"]]["paying_businesses"] = {"value": frac(r["share_pct"]), "date": r["date"],
                                                       "previous": frac(r["previous_pct"]), "previous_date": r["previous_date"],
                                                       "year_ago": frac(r["year_ago_pct"])}

    comp = src.get("epoch_companies")
    if comp:
        for r in comp["companies"]:
            lab = labs[r["lab"]]
            if r.get("valuation"):
                lab["valuation"] = r["valuation"]
            if r.get("total_equity_funding") is not None:
                lab["funding"] = {"value": r["total_equity_funding"], "ipo": r.get("ipo")}
            if r.get("annualized_revenue"):
                lab["revenue"] = r["annualized_revenue"]

    compute = src.get("epoch_compute")
    if compute:
        for r in compute["rows"]:
            labs[r["lab"]]["compute"] = {"value": r["h100e"], "range": [r["low"], r["high"]], "date": r["date"], "method": "estimate",
                                         "entity": r["entity"], "previous": r["previous"], "previous_date": r["previous_date"]}

    hiring = src.get("epoch_hiring")
    if hiring:
        for r in hiring["rows"]:
            labs[r["lab"]]["open_roles"] = {"value": r["open_roles"], "date": r["date"], "method": "calculated", "categories": r["categories"]}

    return list(labs.values())


HISTORY_KPIS = {
    "eci": lambda l: l.get("eci", {}).get("value"),
    "arena": lambda l: l.get("arena", {}).get("value"),
    "apex_agents": lambda l: l.get("apex_agents", {}).get("value"),
    "mirrorcode": lambda l: l.get("mirrorcode", {}).get("value"),
    "releases_12m": lambda l: l.get("releases_12m", {}).get("value"),
    "price_input": lambda l: l.get("price", {}).get("input"),
    "price_output": lambda l: l.get("price", {}).get("output"),
    "sdk_week": lambda l: l.get("sdk_week", {}).get("value"),
    "hf_30d": lambda l: l.get("hf_30d", {}).get("value"),
    "token_share_30d": lambda l: l.get("token_share", {}).get("value"),
    "ramp_paying_share": lambda l: l.get("paying_businesses", {}).get("value"),
    "max_input_tokens": lambda l: l.get("context", {}).get("value"),
    "valuation": lambda l: l.get("valuation", {}).get("value"),
    "revenue": lambda l: l.get("revenue", {}).get("value"),
    "compute_h100e": lambda l: l.get("compute", {}).get("value"),
    "open_roles": lambda l: l.get("open_roles", {}).get("value"),
}


def update_history(table):
    path = HISTORY_DIR / "kpis.csv"
    path.parent.mkdir(parents=True, exist_ok=True)
    d = today().isoformat()
    rows = []
    if path.exists():
        with open(path) as f:
            rows = [r for r in csv.DictReader(f) if r["date"] != d]
    for lab in table:
        for kpi, fn in HISTORY_KPIS.items():
            v = fn(lab)
            if v is not None:
                rows.append({"date": d, "lab": lab["id"], "kpi": kpi, "value": v})
    with open(path, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=HISTORY_FIELDS)
        w.writeheader()
        w.writerows(rows)
    return rows


def main():
    cfg = load_config()
    names = ["epoch_benchmarks", "epoch_models", "epoch_companies", "epoch_compute", "epoch_hiring", "arena", "sec", "prices", "downloads", "huggingface", "openrouter", "ramp",
             "gpu_prices", "trendforce", "memory_index"]
    src = {n: _load(n) for n in names}
    try:
        status = json.loads((SOURCES_DIR / "_status.json").read_text())
    except FileNotFoundError:
        status = {}

    table = build_table(cfg, src)
    history = update_history(table)

    out = {
        "generated_at": now_iso(),
        "labs": table,
        "eci_series": (src["epoch_benchmarks"] or {}).get("eci", []),
        "lead": (src["epoch_benchmarks"] or {}).get("lead"),
        "releases": [r for r in (src["epoch_models"] or {}).get("releases", []) if r["date"] >= "2023-01-01"],
        "sec": (src["sec"] or {}).get("companies", []),
        "hardware": {  # market-wide prices, not tied to a lab
            "gpus": {k: src["gpu_prices"][k] for k in ("week", "week_end", "min_providers", "gpus")} if src["gpu_prices"] else None,
            "memory": (src["trendforce"] or {}).get("items", []),
            "memory_index": (src["memory_index"] or {}).get("months", []),
        },
        "history": history,
        "sources": {n: (s or {}).get("source") for n, s in src.items()},
        "status": status,
    }
    write_json(SITE_DATA / "kpis.json", out)
    print(f"built {SITE_DATA / 'kpis.json'}")


if __name__ == "__main__":
    main()
