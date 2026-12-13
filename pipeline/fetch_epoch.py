"""Epoch AI data: capabilities index, benchmark scores, model releases, company finances.

Epoch AI data is CC BY 4.0: https://epoch.ai/data
"""
import csv
import datetime as dt
import io

from .common import get_zip, match_lab, source_block

BENCH_URL = "https://epoch.ai/data/benchmark_data.zip"
MODELS_URL = "https://epoch.ai/data/ai_models.zip"
COMPANIES_URL = "https://epoch.ai/data/ai_companies.zip"
LICENSE = "CC BY 4.0"
CREDIT = "Epoch AI, Data on AI (epoch.ai/data)"

BENCHMARKS = {
    "gpqa_diamond": ("gpqa_diamond.csv", "GPQA Diamond"),
    "frontiermath": ("frontiermath_tiers_1_3_v2.csv", "FrontierMath Tiers 1-3 (v2)"),
}


def _rows(zf, name):
    with zf.open(name) as f:
        return list(csv.DictReader(io.TextIOWrapper(f, encoding="utf-8")))


def _zip_date(zf):
    return max(dt.datetime(*i.date_time).date() for i in zf.infolist()).isoformat()


def _num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def fetch_benchmarks(sess, cfg):
    labs = cfg["labs"]
    zf = get_zip(sess, BENCH_URL)
    as_of = _zip_date(zf)

    meta_org = {}
    for m in _rows(zf, "model_metadata.csv"):
        for k in (m.get("display_name"), m.get("model_version"), m.get("model_group")):
            if k and m.get("organization"):
                meta_org.setdefault(k, m["organization"])

    eci_rows = []
    for r in _rows(zf, "epoch_capabilities_index/eci_scores.csv"):
        org = r.get("Organization") or meta_org.get(r.get("Display name")) or meta_org.get(r.get("Model"))
        lab = match_lab(org, labs, "epoch_orgs")
        eci = _num(r.get("eci"))
        if not lab or eci is None:
            continue
        eci_rows.append({
            "lab": lab,
            "model": r.get("Display name") or r.get("Model"),
            "eci": eci,
            "ci_low": _num(r.get("eci_ci_low")),
            "ci_high": _num(r.get("eci_ci_high")),
            "date": r.get("date"),
        })

    bench = {}
    for key, (fname, label) in BENCHMARKS.items():
        out = []
        for r in _rows(zf, fname):
            lab = match_lab(r.get("Organization"), labs, "epoch_orgs")
            score = _num(r.get("mean_score"))
            # "fallback" runs let another model answer filtered questions, so they are not the lab's own score
            if not lab or score is None or "fallback" in (r.get("Model version") or "").lower():
                continue
            out.append({
                "lab": lab,
                "model": r.get("Model version"),
                "score": score,
                "stderr": _num(r.get("stderr")),
                "release_date": r.get("Release date"),
            })
        bench[key] = {"label": label, "file": fname, "rows": out}

    return {
        "source": source_block(
            "Epoch AI Benchmarking Hub and Epoch Capabilities Index", BENCH_URL, LICENSE, CREDIT, as_of,
            "Scores are Epoch's own runs (mean_score column), excluding runs with a fallback model. ECI shown with Epoch's confidence interval."),
        "eci": eci_rows,
        "benchmarks": bench,
    }


def fetch_models(sess, cfg):
    labs = cfg["labs"]
    zf = get_zip(sess, MODELS_URL)
    as_of = _zip_date(zf)
    rows = []
    for r in _rows(zf, "notable_ai_models.csv"):
        lab = match_lab(r.get("Organization"), labs, "epoch_orgs")
        d = r.get("Publication date")
        if not lab or not d:
            continue
        rows.append({"lab": lab, "model": r.get("Model"), "date": d})
    return {
        "source": source_block(
            "Epoch AI, Notable AI Models", MODELS_URL, LICENSE, CREDIT, as_of,
            "Models that meet Epoch's notability criteria, by publication date."),
        "releases": rows,
    }


def fetch_companies(sess, cfg):
    zf = get_zip(sess, COMPANIES_URL)
    as_of = _zip_date(zf)
    wanted = {lab["epoch_company"]: lab["id"] for lab in cfg["labs"] if lab.get("epoch_company")}

    totals = {}
    for r in _rows(zf, "ai_companies.csv"):
        if r.get("Name") in wanted:
            totals[wanted[r["Name"]]] = _num(r.get("Total equity funding"))

    valuations, ipo = {}, {}
    for r in _rows(zf, "ai_companies_funding_rounds.csv"):
        lab = wanted.get(r.get("Company"))
        val = _num(r.get("Valuation (post-money)"))
        date = r.get("Close date") or r.get("Report date")
        if not lab or val is None or r.get("Status") != "Closed" or not date:
            continue
        cur = valuations.get(lab)
        is_ipo = "ipo" in (r.get("Id") or "").lower() and "pre-ipo" not in (r.get("Id") or "").lower()
        if is_ipo:
            ipo[lab] = {"date": date, "proceeds": _num(r.get("Funding (equity)"))}
        if cur is None or date > cur["date"]:
            valuations[lab] = {"value": val, "date": date, "confidence": r.get("Confidence"),
                               "kind": "IPO" if is_ipo else "Private round", "source_url": r.get("Source 1")}

    revenue = {}
    for r in _rows(zf, "ai_companies_revenue_reports.csv"):
        lab = wanted.get(r.get("Company"))
        val = _num(r.get("Annualized revenue (USD)"))
        date = r.get("Date")
        if not lab or val is None or not date:
            continue
        cur = revenue.get(lab)
        if cur is None or date > cur["date"]:
            revenue[lab] = {"value": val, "date": date, "type": r.get("Annualized revenue type"),
                            "confidence": r.get("Confidence"), "source_url": r.get("Source 1")}

    rows = []
    for name, lab in wanted.items():
        rows.append({
            "lab": lab,
            "total_equity_funding": totals.get(lab),
            "ipo": ipo.get(lab),
            "valuation": valuations.get(lab),
            "annualized_revenue": revenue.get(lab),
        })
    return {
        "source": source_block(
            "Epoch AI, AI Companies", COMPANIES_URL, LICENSE, CREDIT, as_of,
            "Compiled by Epoch from company statements and media reports; figures are reported, not audited. For a lab that has listed, valuation is its value at the IPO price and equity raised includes IPO proceeds."),
        "companies": rows,
    }
