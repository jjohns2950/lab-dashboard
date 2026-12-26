"""Share of U.S. businesses on Ramp that pay each AI lab, by month (Ramp AI Index).

https://ramp.com/data/ai-index. Ramp calls the data free but publishes no reuse license.
The page embeds its chart data as JSON in script tags; this reads the `adoptionVendor` table from there.
"""
import datetime as dt
import json
import re

from .common import get, source_block

URL = "https://ramp.com/data/ai-index"
TABLE = '"adoptionVendor":'
COLUMNS = {"date_month", "vendor", "adoption_rate_pct"}
CHUNK = re.compile(r'self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)')


def parse(page):
    """Return the vendor table embedded in the page as a list of rows."""
    text = "".join(json.loads(c) for c in CHUNK.findall(page))
    at = text.find(TABLE)
    if at < 0:
        raise ValueError("adoptionVendor table not found on the page")
    rows, _ = json.JSONDecoder().raw_decode(text, at + len(TABLE))
    if not rows or COLUMNS - set(rows[0]):
        raise ValueError("adoptionVendor columns changed")
    return rows


def month_end(first_day):
    d = dt.date.fromisoformat(first_day)
    return ((d.replace(day=28) + dt.timedelta(days=4)).replace(day=1) - dt.timedelta(days=1)).isoformat()


def fetch(sess, cfg):
    series = {}
    for r in parse(get(sess, URL).text):
        series.setdefault(r["vendor"], {})[r["date_month"]] = r["adoption_rate_pct"]
    latest = max(m for s in series.values() for m in s)
    year, rest = latest.split("-", 1)
    year_ago = f"{int(year) - 1}-{rest}"

    rows = []
    for lab in cfg["labs"]:
        s = series.get(lab["ramp_vendor"], {})
        earlier = [m for m in s if m < latest]
        rows.append({
            "lab": lab["id"],
            "vendor": lab["ramp_vendor"],
            "date": month_end(latest),
            "share_pct": s.get(latest),
            "previous_pct": s[max(earlier)] if earlier else None,
            "previous_date": month_end(max(earlier)) if earlier else None,
            "year_ago_pct": s.get(year_ago),
        })
    return {
        "source": source_block(
            "Ramp AI Index", URL, "No license published", "Ramp AI Index", month_end(latest),
            "Copyright Ramp Business Corporation. Share of U.S. businesses on Ramp with a payment to the lab in the month. "
            "Ramp customers only, not all businesses. A business can pay several labs. "
            "Ramp does not report Google, Meta or Alibaba in this table."),
        "vendors": sorted(series),
        "rows": rows,
    }
