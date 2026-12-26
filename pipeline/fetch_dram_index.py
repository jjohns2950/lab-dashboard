"""Korea's DRAM export price index, monthly, in dollar terms (Bank of Korea ECOS).

API: https://ecos.bok.or.kr/api/. Needs a free key in the ECOS_API_KEY environment variable (a repo secret).
"""
import calendar
import os

from .common import get, source_block, today

API = "https://ecos.bok.or.kr/api/StatisticSearch"
TABLE, DRAM, DOLLAR = "402Y016", "30911201AA", "D"  # Export Price Indices (Item Groups); DRAM; Dollar Basis
START = "202301"
PAGE = 10  # the largest page every key allows


def fetch(sess, cfg):
    key = (os.environ.get("ECOS_API_KEY") or "").strip()
    if not key:
        raise RuntimeError("ECOS_API_KEY is not set")
    rows, total = [], 1
    while len(rows) < total:
        path = f"{key}/json/en/{len(rows) + 1}/{len(rows) + PAGE}/{TABLE}/M/{START}/{today():%Y%m}/{DRAM}/{DOLLAR}"
        body = get(sess, f"{API}/{path}").json()
        if not body.get("StatisticSearch", {}).get("row"):  # errors arrive as {"RESULT": {...}} with HTTP 200
            raise ValueError(f"no data from ECOS: {body.get('RESULT')}")
        total = body["StatisticSearch"]["list_total_count"]
        rows += body["StatisticSearch"]["row"]
    if any(r["ITEM_NAME1"] != "DRAM" or r["ITEM_NAME2"] != "Dollar Basis" for r in rows):
        raise ValueError("the ECOS item codes no longer mean DRAM on a dollar basis")

    def month_end(t):
        y, m = int(t[:4]), int(t[4:])
        return f"{y}-{m:02d}-{calendar.monthrange(y, m)[1]}"

    months = [{"date": month_end(r["TIME"]), "value": float(r["DATA_VALUE"])} for r in sorted(rows, key=lambda r: r["TIME"])]
    return {
        "source": source_block(
            "Bank of Korea ECOS", "https://ecos.bok.or.kr/", "Free with credit, under Bank of Korea terms", "Bank of Korea", months[-1]["date"],
            "Export price index for DRAM, dollar basis, " + rows[0]["UNIT_NAME"] + ". Covers Korea's DRAM exports as a whole; "
            "the high-bandwidth memory in AI chips is not shown separately. Recent months are preliminary."),
        "unit": rows[0]["UNIT_NAME"],
        "months": months,
    }
