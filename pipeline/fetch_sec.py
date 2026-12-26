"""Quarterly revenue, capital expenditure and operating cash flow of public parents and backers, from SEC XBRL company facts.

API: https://data.sec.gov/api/xbrl/companyfacts/CIK##########.json (public domain US government data)
10-Q cash-flow figures are year-to-date, so single quarters are derived by subtraction.
"""
import datetime as dt
import os

from .common import get, session, source_block

URL = "https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json"
REVENUE_TAGS = ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "SalesRevenueNet"]
CAPEX_TAGS = ["PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets"]
CASH_FLOW_TAGS = ["NetCashProvidedByUsedInOperatingActivities"]
QUARTERS_KEPT = 8


def _d(s):
    return dt.date.fromisoformat(s)


def _facts(gaap, tag):
    units = gaap.get(tag, {}).get("units", {}).get("USD", [])
    best = {}
    for f in units:
        if f.get("form") not in ("10-Q", "10-K", "10-Q/A", "10-K/A") or "start" not in f:
            continue
        key = (f["start"], f["end"])
        if key not in best or f.get("filed", "") > best[key].get("filed", ""):
            best[key] = f
    return best


def quarterly(facts):
    """Single-quarter values keyed by quarter end date, with how each was obtained."""
    out = {}
    for (s, e), f in facts.items():
        days = (_d(e) - _d(s)).days
        if 80 <= days <= 100:
            out[e] = {"value": f["val"], "method": "reported", "form": f["form"], "filed": f.get("filed")}
    for (s, e), f in facts.items():
        days = (_d(e) - _d(s)).days
        if days <= 100 or e in out:
            continue
        for (s2, e2), f2 in facts.items():
            gap = (_d(e) - _d(e2)).days
            if s2 == s and 80 <= gap <= 100:
                out[e] = {"value": f["val"] - f2["val"], "method": "calculated",
                          "form": f["form"], "filed": f.get("filed"),
                          "calc": f"{s}..{e} minus {s2}..{e2}"}
                break
    return out


def _pick(gaap, tags):
    best_tag, best_q = None, {}
    for t in tags:
        q = quarterly(_facts(gaap, t))
        if q and (not best_q or max(q) > max(best_q)):
            best_tag, best_q = t, q
    return best_tag, best_q


def capex_ratio(capex, cash_flow):
    """Capital expenditure divided by operating cash flow: per quarter, and over each run of four consecutive quarters.

    A period is left out if either input is missing, its quarters are not consecutive, or cash flow is not positive.
    """
    spent = {q["end"]: q["value"] for q in capex}
    cash = {q["end"]: q["value"] for q in cash_flow}
    ends = sorted(set(spent) & set(cash))
    quarters = [{"end": e, "value": spent[e] / cash[e]} for e in ends if cash[e] > 0]
    trailing = []
    for i in range(3, len(ends)):
        run = ends[i - 3:i + 1]
        if any(not 80 <= (_d(b) - _d(a)).days <= 100 for a, b in zip(run, run[1:])):
            continue
        s, c = sum(spent[e] for e in run), sum(cash[e] for e in run)
        if c > 0:
            trailing.append({"end": run[-1], "value": s / c, "capex": s, "operating_cash_flow": c})
    return {"method": "calculated", "quarters": quarters, "trailing_4q": trailing}


def fetch(_sess, cfg):
    sess = session(os.environ.get("SEC_USER_AGENT") or None)
    rows = []
    latest = None
    for co in cfg["sec_companies"]:
        data = get(sess, URL.format(cik=co["cik"])).json()
        gaap = data.get("facts", {}).get("us-gaap", {})
        entry = {"company": co["name"], "role": co["role"], "cik": co["cik"]}
        for label, tags in (("revenue", REVENUE_TAGS), ("capex", CAPEX_TAGS),
                            ("operating_cash_flow", CASH_FLOW_TAGS)):
            tag, q = _pick(gaap, tags)
            ends = sorted(q)[-QUARTERS_KEPT:]
            entry[label] = {"tag": tag, "quarters": [{"end": e, **q[e]} for e in ends]}
            if ends and (latest is None or ends[-1] > latest):
                latest = ends[-1]
        entry["capex_ratio"] = capex_ratio(entry["capex"]["quarters"], entry["operating_cash_flow"]["quarters"])
        rows.append(entry)
    return {
        "source": source_block(
            "SEC EDGAR XBRL company facts", "https://www.sec.gov/search-filings/edgar-application-programming-interfaces",
            "Public domain (US government)", "U.S. Securities and Exchange Commission, EDGAR", latest,
            "Quarter values marked 'calculated' are year-to-date filings minus the prior year-to-date filing. "
            "Capital spending as a share of operating cash flow is calculated from the two reported lines."),
        "companies": rows,
    }
