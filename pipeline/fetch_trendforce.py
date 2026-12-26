"""Memory chip and module prices from TrendForce's public price page.

https://www.trendforce.com/price/dram/dram_spot. TrendForce reserves all rights; the site owner chose to show these.
The page shows only the latest session and its history needs a login, so each day's values are kept from run to run.
"""
import html
import json
import re

from .common import SOURCES_DIR, get, source_block

URL = "https://www.trendforce.com/price/dram/dram_spot"
# table title on the page, item on the page, name on the site, price type
ITEMS = [
    ("DRAM Spot Price", "DDR5 16Gb (2Gx8) 4800/5600", "DDR5 16Gb chip", "spot"),
    ("DRAM Spot Price", "DDR4 16Gb (2Gx8) 3200", "DDR4 16Gb chip", "spot"),
    ("DRAM Contract Price", "DDR4 16Gb 2Gx8", "DDR4 16Gb chip", "contract"),
    ("DRAM Spot Price", "DDR4 8Gb (1Gx8) 3200", "DDR4 8Gb chip", "spot"),
    ("DRAM Contract Price", "DDR4 8Gb 1Gx8", "DDR4 8Gb chip", "contract"),
    ("Module Spot Price", "DDR5 RDIMM 32GB 4800/5600", "DDR5 32GB server module", "spot"),
    ("GDDR Spot Price", "GDDR6 8Gb", "GDDR6 8Gb graphics chip", "spot"),
]
GB = {"DDR5 32GB server module": 32}  # capacity, for the items the site also shows as a price per GB
_TAG = re.compile(r"<[^>]+>")


def _text(s):
    return " ".join(html.unescape(_TAG.sub(" ", s)).split())


def parse(page):
    """Return {table title: {"date", "rows": {item: {column: text}}}} for the price tables on the page."""
    tables = {}
    for block in re.split(r'(?=<div class="price-title")', page)[1:]:
        title = _text(block.split("</div>", 1)[0])
        updated = re.search(r"Last Update (\d{4}-\d{2}-\d{2})", block)
        cols = [_text(c) for c in re.findall(r"<th[^>]*>(.*?)</th>", block, re.S)]
        if not updated or "Session Average" not in cols:
            continue
        rows = {}
        for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", block, re.S):
            cells = [_text(c) for c in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)]
            if len(cells) == len(cols):
                rows[cells[0]] = dict(zip(cols, cells))
        tables[title] = {"date": updated.group(1), "rows": rows}
    return tables


def _saved():
    try:
        return {(i["name"], i["type"]): i["history"] for i in json.loads((SOURCES_DIR / "trendforce.json").read_text())["items"]}
    except FileNotFoundError:
        return {}


def fetch(sess, cfg):
    tables, saved, items = parse(get(sess, URL).text), _saved(), []
    num = lambda s: float(s.replace(",", ""))
    for title, item, name, kind in ITEMS:
        # the contract table's title also names its period, such as "DRAM Contract Price (2H Oct)"
        full = next((t for t in tables if t == title or t.startswith(title + " (")), None)
        row = tables[full]["rows"].get(item) if full else None
        if row is None:
            raise ValueError(f"{item} not found under {title}")
        date, value = tables[full]["date"], num(row["Session Average"])
        history = {p["date"]: p["value"] for p in saved.get((name, kind), [])}
        history[date] = value
        items.append({
            "name": name, "type": kind, "item": item, "gb": GB.get(name), "date": date, "value": value,
            "low": num(row["Session Low"]), "high": num(row["Session High"]),
            "period": full[len(title) + 2:-1] if full != title else None,
            "history": [{"date": d, "value": history[d]} for d in sorted(history)],
        })
    return {
        "source": source_block(
            "TrendForce DRAM prices", URL, "All rights reserved (© TrendForce)", "TrendForce", max(i["date"] for i in items),
            "Session averages in US$ per chip or module. Spot prices are for immediate purchase; contract prices are what large buyers negotiate. "
            "Tables update on different days, so each price has its own date."),
        "items": items,
    }
