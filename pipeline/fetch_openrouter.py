"""Each lab's share of the tokens processed on OpenRouter over the last 30 complete days.

https://openrouter.ai/api/v1/datasets/exports/README.md (dataset rankings-daily, CC BY 4.0, no key needed)
"""
import csv
import io
from collections import Counter, defaultdict

from .common import get, source_block

URL = "https://openrouter.ai/api/v1/datasets/exports/rankings-daily/latest.csv"
PAGE = "https://openrouter.ai/rankings"
COLUMNS = {"date", "model_permaslug", "total_tokens", "share_of_daily_tokens"}
OTHER = "other"  # one row per day that sums every model outside that day's top 50


def fetch(sess, cfg):
    reader = csv.DictReader(io.StringIO(get(sess, URL).text))
    missing = COLUMNS - set(reader.fieldnames or [])
    if missing:
        raise ValueError("missing columns: " + ", ".join(sorted(missing)))
    org_lab = {org: lab["id"] for lab in cfg["labs"] for org in lab["openrouter_orgs"]}

    tokens, days, models = Counter(), defaultdict(set), defaultdict(Counter)
    share_sum = Counter()
    for r in reader:
        slug, n = r["model_permaslug"], int(r["total_tokens"])
        owner = OTHER if slug == OTHER else org_lab.get(slug.split("/")[0], "untracked")
        tokens[owner] += n
        days[owner].add(r["date"])
        models[owner][slug] += n
        share_sum[r["date"]] += float(r["share_of_daily_tokens"])

    total = sum(tokens.values())
    if not total:
        raise ValueError("no token rows")
    dates = sorted(share_sum)
    rows = []
    for lab in cfg["labs"]:
        lid = lab["id"]
        top = models[lid].most_common(1)
        rows.append({
            "lab": lid,
            "orgs": lab["openrouter_orgs"],
            "tokens_30d": tokens[lid] or None,
            "share": round(tokens[lid] / total, 6) if tokens[lid] else None,
            "days_in_top50": len(days[lid]),
            "top_model": {"id": top[0][0], "tokens": top[0][1]} if top else None,
        })
    return {
        "source": source_block(
            "OpenRouter model rankings, daily token share", PAGE, "CC BY 4.0", "OpenRouter", dates[-1],
            "Calculated: each lab's prompt and completion tokens over 30 days, divided by all public OpenRouter tokens. "
            "Shares are minimums, because models outside a day's top 50 are only reported as \"other\". "
            "Covers OpenRouter traffic, not the whole market. Each provider counts tokens with its own tokenizer."),
        "first_day": dates[0],
        "last_day": dates[-1],
        "days": len(dates),
        "days_with_other": len(days[OTHER]),
        "daily_share_sum_range": [round(min(share_sum.values()), 6), round(max(share_sum.values()), 6)],
        "total_tokens": total,
        "untracked_share": round(tokens["untracked"] / total, 6),
        "other_share": round(tokens[OTHER] / total, 6),
        "rows": rows,
    }
