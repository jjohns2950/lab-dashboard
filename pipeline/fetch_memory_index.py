"""Japan's export price index for memory chips, monthly, in contract currency (Bank of Japan, no key needed).

API manual: https://www.stat-search.boj.or.jp/info/api_manual_en.pdf
"""
import calendar

from .common import get, source_block, today

API = "https://www.stat-search.boj.or.jp/api/v1/getDataCode"
SERIES = "PRCG20_2300550006"
NAME, BASIS = "MOS memory integrated circuits", "Export Price Index (contract currency basis)"
START = "202301"


def fetch(sess, cfg):
    body = get(sess, API, params={"format": "json", "lang": "en", "db": "PR01", "code": SERIES,
                                  "startDate": START, "endDate": f"{today():%Y%m}"}).json()
    found = body.get("RESULTSET") or []
    if len(found) != 1:
        raise ValueError(f"expected one Bank of Japan series, got {len(found)}: {body.get('MESSAGE')}")
    s = found[0]
    if NAME not in s["NAME_OF_TIME_SERIES"] or BASIS not in s["CATEGORY"]:
        raise ValueError("the Bank of Japan series code no longer means export prices of memory chips")
    if s["UNIT"] != "CY2020 average=100":
        raise ValueError(f"unexpected index base: {s['UNIT']}")

    months = []
    for t, v in zip(s["VALUES"]["SURVEY_DATES"], s["VALUES"]["VALUES"]):
        if v is not None:  # months not yet published are null
            y, m = divmod(int(t), 100)
            months.append({"date": f"{y}-{m:02d}-{calendar.monthrange(y, m)[1]}", "value": float(v)})
    return {
        "source": source_block(
            "Bank of Japan Time-Series Data Search", "https://www.stat-search.boj.or.jp/index_en.html",
            "Free with credit, non-commercial (© Bank of Japan)", "Bank of Japan", months[-1]["date"],
            "Export price index for MOS memory integrated circuits, contract currency basis, 2020 = 100. Prices charged by exporters in Japan, "
            "not import prices. All memory chip types together; the Bank does not give the split between DRAM and flash. Recent months can be revised."),
        "months": months,
    }
