"""Advertised GPU rental prices per hour: on-demand, spot and reserved (GetDeploying, CC BY 4.0).

https://getdeploying.com/dataset/gpu-prices. The file holds the last 53 weeks, so older weeks are kept from the
previous run. Each value is the median of the providers' own medians, so a provider with many listings counts once.
"""
import csv
import datetime as dt
import io
import json

from .common import SOURCES_DIR, get, source_block

URL = "https://getdeploying.com/dataset/gpu-prices"
FILE = URL + "/weekly.csv"
GPUS = [("nvidia-h100", "H100"), ("nvidia-h200", "H200"), ("nvidia-b200", "B200"), ("nvidia-b300", "B300")]
KINDS = {"ON_DEMAND": "on_demand", "SPOT": "spot"}
MIN_PROVIDERS = 5  # a median of fewer providers says more about who is listed than about the market


def _saved():
    try:
        return {g["id"]: g for g in json.loads((SOURCES_DIR / "gpu_prices.json").read_text())["gpus"]}
    except FileNotFoundError:
        return {}


def fetch(sess, cfg):
    rows = [r for r in csv.DictReader(io.StringIO(get(sess, FILE).text)) if r["gpu_slug"] in dict(GPUS)]
    latest = max(r["date"] for r in rows)
    saved, gpus = _saved(), []
    for slug, name in GPUS:
        mine = [r for r in rows if r["gpu_slug"] == slug]
        point = lambda r: {"value": float(r["provider_median_price"]), "providers": int(r["provider_count"])}
        gpu = {"id": slug, "name": name}
        for kind, key in KINDS.items():
            weeks = {p["week"]: p for p in saved.get(slug, {}).get(key, [])}
            weeks.update({r["date"]: {"week": r["date"], **point(r)} for r in mine if r["billing_type"] == kind})
            gpu[key] = [weeks[w] for w in sorted(weeks) if weeks[w]["providers"] >= MIN_PROVIDERS]
        # reserved listings that state a term; those without one cannot be placed on the curve
        gpu["reserved"] = sorted(({"months": int(r["reservation_months"]), **point(r)} for r in mine
                                  if r["billing_type"] == "RESERVATION" and r["reservation_months"] and r["date"] == latest),
                                 key=lambda p: p["months"])
        gpus.append(gpu)
    week_end = (dt.date.fromisoformat(latest) + dt.timedelta(days=6)).isoformat()
    return {
        "source": source_block(
            "GetDeploying GPU rental price history", URL, "CC BY 4.0", "GetDeploying", latest,
            "Advertised prices per GPU per hour, not confirmed as available. Median of the providers' medians, by week starting Monday; "
            f"the latest week can still change. Weeks and terms with fewer than {MIN_PROVIDERS} providers are left out."),
        "week": latest,
        "week_end": week_end,
        "min_providers": MIN_PROVIDERS,
        "gpus": gpus,
    }
