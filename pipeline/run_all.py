"""Run every fetcher, keep the last good file for any source that fails, then build the site data.

Usage: python -m pipeline.run_all [--only name1,name2]
"""
import argparse
import datetime as dt
import json
import sys
import traceback

from . import (build, fetch_arena, fetch_downloads, fetch_epoch, fetch_gpu_prices, fetch_hf, fetch_memory_index, fetch_openrouter,
               fetch_prices, fetch_ramp, fetch_sec, fetch_trendforce)
from .common import SOURCES_DIR, load_config, now_iso, redact, session, today, write_json

FETCHERS = {
    "epoch_benchmarks": fetch_epoch.fetch_benchmarks,
    "epoch_models": fetch_epoch.fetch_models,
    "epoch_companies": fetch_epoch.fetch_companies,
    "epoch_compute": fetch_epoch.fetch_compute,
    "epoch_hiring": fetch_epoch.fetch_hiring,
    "arena": fetch_arena.fetch,
    "sec": fetch_sec.fetch,
    "prices": fetch_prices.fetch,
    "downloads": fetch_downloads.fetch,
    "huggingface": fetch_hf.fetch,
    "openrouter": fetch_openrouter.fetch,
    "ramp": fetch_ramp.fetch,
    "gpu_prices": fetch_gpu_prices.fetch,
    "trendforce": fetch_trendforce.fetch,
    "memory_index": fetch_memory_index.fetch,
}


def _labs(rows):
    return {r["lab"] for r in rows}


def validate(name, res, cfg):
    """Reject a fetch whose shape changed, so a renamed column or a bad org can't overwrite good data."""
    n_labs = len(cfg["labs"])
    checks = []
    if name == "epoch_benchmarks":
        checks = [("ECI labs", len(_labs(res["eci"])), n_labs - 1)]
        checks += [(k + " labs", len(_labs(b["rows"])), n_labs - 2) for k, b in res["benchmarks"].items()]
        checks += [(k + " scores between 0 and 1", int(all(0 <= r["score"] <= 1 for r in b["rows"])), 1) for k, b in res["benchmarks"].items()]
        checks += [("ECI rows that state model access", sum(1 for r in res["eci"] if r["access"]), int(0.9 * len(res["eci"]))),
                   ("mirrorcode standard errors", sum(1 for r in res["benchmarks"]["mirrorcode"]["rows"] if r["stderr"] is not None and 0 <= r["stderr"] < 0.5),
                    len(res["benchmarks"]["mirrorcode"]["rows"]))]
        checks += [("apex_agents standard errors", sum(1 for r in res["benchmarks"]["apex_agents"]["rows"] if r["stderr"] and 0 < r["stderr"] < 0.5),
                    len(res["benchmarks"]["apex_agents"]["rows"]))]
        checks += [("ECI draws", res["lead"]["draws"], 100),
                   ("ECI draws match the published intervals", int(res["lead"]["interval_gap"] < 1), 1),
                   ("labs with chances of being ahead", len(res["lead"]["beats"]), len(_labs(res["eci"])))]
    elif name == "epoch_models":
        checks = [("release labs", len(_labs(res["releases"])), n_labs - 1)]
    elif name == "epoch_companies":
        checks = [("valuations", sum(1 for c in res["companies"] if c.get("valuation")), 3)]
    elif name == "epoch_compute":
        checks = [("compute labs", len(_labs(res["rows"])), 5),
                  ("medians inside their range", sum(1 for r in res["rows"] if r["low"] and r["h100e"] and r["high"] and r["low"] <= r["h100e"] <= r["high"]), len(res["rows"]))]
    elif name == "epoch_hiring":
        age = (today() - dt.date.fromisoformat(res["source"]["as_of"])).days
        checks = [("hiring labs with open roles", sum(1 for r in res["rows"] if r["open_roles"]), 2),
                  ("last day is at most 14 days old", int(age <= 14), 1)]
    elif name == "arena":
        checks = [("arena labs", len(_labs(res["rows"])), n_labs - 2), ("arena models", res["total_models"], 50)]
    elif name == "sec":
        checks = [(c["company"] + " " + k, len(c[k]["quarters"]), 4) for c in res["companies"] for k in ("revenue", "capex", "operating_cash_flow")]
        checks += [(c["company"] + " capex and cash flow end on the same quarter",
                    int(c["capex"]["quarters"][-1:] != [] and c["operating_cash_flow"]["quarters"][-1:] != []
                        and c["capex"]["quarters"][-1]["end"] == c["operating_cash_flow"]["quarters"][-1]["end"]), 1) for c in res["companies"]]
    elif name == "prices":
        checks = [("prices found", sum(1 for r in res["rows"] if r.get("key")), n_labs - 2),
                  ("context lengths", sum(1 for r in res["rows"] if r.get("context_tokens")), n_labs - 2)]
    elif name == "downloads":
        checks = [(f"{r['lab']} {p}", v, 1) for r in res["rows"] for p, v in list(r["pypi"].items()) + list(r["npm"].items())]
    elif name == "huggingface":
        checks = [(f"HF org {org}", n, 1) for r in res["rows"] for org, n in r["models_per_org"].items()]
    elif name == "openrouter":
        lo, hi = res["daily_share_sum_range"]
        age = (today() - dt.date.fromisoformat(res["last_day"])).days
        checks = [("days", res["days"], 30), ("days with an 'other' row", res["days_with_other"], res["days"]),
                  ("daily shares sum to 1", int(abs(lo - 1) < 0.001 and abs(hi - 1) < 0.001), 1),
                  ("last day is at most 3 days old", int(age <= 3), 1),
                  ("token share labs", sum(1 for r in res["rows"] if r["share"]), 5)]
    elif name == "ramp":
        age = (today() - dt.date.fromisoformat(res["source"]["as_of"])).days
        found = [r["share_pct"] for r in res["rows"] if r["share_pct"] is not None]
        checks = [("Ramp labs", len(found), sum(1 for lab in cfg["labs"] if lab["ramp_vendor"])),
                  ("shares between 0% and 100%", sum(1 for v in found if 0 <= v <= 100), len(found)),
                  ("last month ended at most 75 days ago", int(age <= 75), 1)]
    elif name == "gpu_prices":
        now = [g["on_demand"][-1] for g in res["gpus"] if g["on_demand"] and g["on_demand"][-1]["week"] == res["week"]]
        every = [p["value"] for g in res["gpus"] for p in g["on_demand"] + g["spot"] + g["reserved"]]
        checks = [("GPUs with enough providers this week", len(now), len(res["gpus"])),
                  ("latest week began at most 14 days ago", int((today() - dt.date.fromisoformat(res["week"])).days <= 14), 1),
                  ("prices between $0.10 and $100", sum(1 for v in every if 0.1 <= v <= 100), len(every))]
    elif name == "trendforce":
        limit = {"spot": 45, "contract": 100}  # days; some spot tables and all contract tables update slowly
        checks = [("averages inside their range", sum(1 for i in res["items"] if 0 < i["low"] <= i["value"] <= i["high"]), len(res["items"])),
                  ("prices recent enough", sum(1 for i in res["items"] if (today() - dt.date.fromisoformat(i["date"])).days <= limit[i["type"]]), len(res["items"]))]
    elif name == "memory_index":
        checks = [("months", len(res["months"]), 24), ("positive values", sum(1 for m in res["months"] if m["value"] > 0), len(res["months"])),
                  ("last month ended at most 75 days ago", int((today() - dt.date.fromisoformat(res["source"]["as_of"])).days <= 75), 1)]
    bad = [f"{label}: {got} < {need}" for label, got, need in checks if (got or 0) < need]
    if bad:
        raise ValueError("validation failed: " + "; ".join(bad))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    args = ap.parse_args()
    only = [x for x in args.only.split(",") if x]

    cfg = load_config()
    sess = session()
    status_path = SOURCES_DIR / "_status.json"
    try:
        status = json.loads(status_path.read_text())
    except (FileNotFoundError, ValueError):
        status = {}

    failures = 0
    for name, fn in FETCHERS.items():
        if only and name not in only:
            continue
        st = status.get(name, {})
        st["last_attempt"] = now_iso()
        try:
            result = fn(sess, cfg)
            validate(name, result, cfg)
            write_json(SOURCES_DIR / f"{name}.json", result)
            st.update({"ok": True, "last_success": st["last_attempt"], "error": None})
            print(f"ok   {name}")
        except Exception as e:  # keep the previous file; record the error for the page and the log
            failures += 1
            msg = redact(f"{type(e).__name__}: {e}")[:500]
            st.update({"ok": False, "error": msg})
            print(f"FAIL {name}: {msg}", file=sys.stderr)
            print(redact(traceback.format_exc()), file=sys.stderr)
        status[name] = st
    write_json(status_path, status)

    build.main()
    # Fail the job only if every source failed; partial failures show on the page instead.
    return 1 if failures and failures == len([n for n in FETCHERS if not only or n in only]) else 0


if __name__ == "__main__":
    sys.exit(main())
