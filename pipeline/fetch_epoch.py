"""Epoch AI data: capabilities index, benchmark scores, model releases, company finances, compute, open roles.

Epoch AI data is CC BY 4.0: https://epoch.ai/data
"""
import csv
import datetime as dt
import io
import json

from .common import get, get_zip, match_lab, source_block

BENCH_URL = "https://epoch.ai/data/benchmark_data.zip"
MODELS_URL = "https://epoch.ai/data/ai_models.zip"
COMPANIES_URL = "https://epoch.ai/data/ai_companies.zip"
COMPUTE_URL = "https://epoch.ai/data/ai_chip_users.zip"
COMPUTE_PAGE = "https://epoch.ai/data/ai-chip-users"
HIRING_URL = "https://epoch.ai/data/frontier_lab_hiring_open_roles_by_category.csv"
HIRING_PAGE = "https://epoch.ai/data/frontier-lab-hiring"
LICENSE = "CC BY 4.0"
CREDIT = "Epoch AI, Data on AI (epoch.ai/data)"

# Epoch's own runs and the scores it collects from others use different columns, and different units for the error.
# APEX-Agents: the "Standard Error" column copies the ± on Mercor's leaderboard, in points. It is read as a 95% margin (1.96
# standard errors), because all of its values exceed the largest standard error that 240 independent tasks allow, sqrt(p(1-p)/240).
BENCHMARKS = {
    "apex_agents": {"file": "apex_agents_external.csv", "label": "APEX-Agents (Pass@1)", "score": "Pass@1 score",
                    "stderr": "Pass@1 Standard Error", "stderr_scale": 0.01 / 1.96, "model": "Name"},
    "mirrorcode": {"file": "mirrorcode.csv", "label": "MirrorCode", "score": "mean_score",
                   "stderr": "stderr", "stderr_scale": 1, "model": "Model version"},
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


def _lead_chances(zf, eci_rows):
    """How often each lab's best model beats another lab's, over Epoch's joint draws of every model's index score.

    Models are compared within one draw, because their errors are shared. The draws are already on the index
    scale, so the file's scaling factors are not applied again.
    """
    with zf.open("epoch_capabilities_index/eci_bootstraps.json") as f:
        boot = json.load(f)
    if boot.get("eci_scaled") is not True:
        raise ValueError("ECI draws are not on the index scale")
    column = {name: i for i, name in enumerate(boot["model"]["names"])}
    draws = boot["model"]["capability_samples"]
    models = {}
    for r in eci_rows:
        if r["model"] in column:
            models.setdefault(r["lab"], []).append(column[r["model"]])

    # each lab's current best must have draws that reproduce its published interval, or the files are out of step
    best = {}
    for r in eci_rows:
        if r["lab"] not in best or r["eci"] > best[r["lab"]]["eci"]:
            best[r["lab"]] = r
    gap = 0
    for r in best.values():
        if r["model"] not in column:
            raise ValueError(f"no ECI draws for {r['model']}")
        v = sorted(d[column[r["model"]]] for d in draws)
        gap = max(gap, abs(v[int(0.05 * len(v))] - r["ci_low"]), abs(v[int(0.95 * len(v)) - 1] - r["ci_high"]))

    top = [{lab: max(d[i] for i in cols) for lab, cols in models.items()} for d in draws]
    return {
        "method": "calculated",
        "draws": len(draws),
        "interval_gap": round(gap, 3),
        "beats": {a: {b: sum(t[a] > t[b] for t in top) / len(top) for b in models if b != a} for a in models},
    }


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
            "access": r.get("Model accessibility") or None,
        })

    bench = {}
    for key, b in BENCHMARKS.items():
        out = []
        for r in _rows(zf, b["file"]):
            lab = match_lab(r.get("Organization"), labs, "epoch_orgs")
            score = _num(r.get(b["score"]))
            # "fallback" runs let another model answer filtered questions, so they are not the lab's own score
            if not lab or score is None or "fallback" in (r.get("Model version") or "").lower():
                continue
            stderr = _num(r.get(b["stderr"]))
            out.append({
                "lab": lab,
                "model": (r.get(b["model"]) or r.get("Model version") or "").split(" [")[0],
                "score": score,
                "stderr": None if stderr is None else stderr * b["stderr_scale"],
                "release_date": r.get("Release date"),
            })
        bench[key] = {"label": b["label"], "file": b["file"], "rows": out}

    return {
        "source": source_block(
            "Epoch AI Benchmarking Hub and Epoch Capabilities Index", BENCH_URL, LICENSE, CREDIT + "; APEX-Agents by Mercor", as_of,
            "MirrorCode scores are Epoch's own runs, excluding runs with a fallback model. APEX-Agents scores are Mercor's, as collected in Epoch's file (Pass@1 column); their published margins are read as 95% margins, which Mercor does not state. ECI shown with Epoch's 90% credible interval. Chances of one lab being ahead of another are calculated from Epoch's posterior draws."),
        "eci": eci_rows,
        "benchmarks": bench,
        "lead": _lead_chances(zf, eci_rows),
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


def fetch_compute(sess, cfg):
    """Compute each lab was using at a year-end, in H100 equivalents: Epoch's median and 90% range."""
    zf = get_zip(sess, COMPUTE_URL)
    wanted = {lab["epoch_compute"]: lab["id"] for lab in cfg["labs"] if lab.get("epoch_compute")}
    by_date = {}
    for r in _rows(zf, "year_end_by_lab.csv"):
        if r["Lab"] in wanted:
            by_date.setdefault(r["Date"], {})[wanted[r["Lab"]]] = {
                "entity": r["Lab"], "h100e": _num(r["h100e_med"]),
                "low": _num(r["h100e_p5"]), "high": _num(r["h100e_p95"])}

    # Use the newest year-end that covers every lab, so the bars always compare the same date.
    complete = sorted(d for d, labs in by_date.items() if len(labs) == len(wanted))
    if not complete:
        raise ValueError("no year-end covers all of: " + ", ".join(sorted(wanted)))
    date = complete[-1]
    prev_date = f"{int(date[:4]) - 1}{date[4:]}"
    prev = by_date.get(prev_date, {})
    rows = [{"lab": lab, "date": date, **v, "previous": prev.get(lab, {}).get("h100e"), "previous_date": prev_date}
            for lab, v in by_date[date].items()]
    return {
        "source": source_block(
            "Epoch AI, AI Chip Users", COMPUTE_PAGE, LICENSE, CREDIT, date,
            f"Epoch's model estimates (file dated {_zip_date(zf)}), not disclosures: median and 90% range of the compute each lab was using, "
            "owned or rented, in H100 equivalents. Google DeepMind and Meta Superintelligence Labs exclude their parents' other uses. "
            "xAI is listed as SpaceXAI. Epoch publishes no estimate for the other labs."),
        "rows": rows,
    }


def fetch_hiring(sess, cfg):
    """Open job postings per lab on the newest day that covers every tracked lab."""
    reader = csv.DictReader(io.StringIO(get(sess, HIRING_URL).content.decode("utf-8-sig")))
    wanted = {lab["epoch_hiring"]: lab["id"] for lab in cfg["labs"] if lab.get("epoch_hiring")}
    days = {}
    for r in reader:
        if r["lab"] in wanted:
            cats = days.setdefault(r["date"], {}).setdefault(wanted[r["lab"]], {})
            cats[r["category"]] = cats.get(r["category"], 0) + int(r["open_postings"])
    complete = sorted(d for d, labs in days.items() if len(labs) == len(wanted))
    if not complete:
        raise ValueError("no day covers all of: " + ", ".join(sorted(wanted)))
    date = complete[-1]
    return {
        "source": source_block(
            "Epoch AI, Frontier Lab Hiring", HIRING_PAGE, LICENSE, CREDIT, date,
            "Calculated: job postings open on the lab's own careers site, summed over Epoch's categories. Epoch publishes counts seven days late "
            "and tracks only Anthropic and OpenAI. A posting is not always one job, and a language model assigns the categories."),
        "rows": [{"lab": lab, "date": date, "open_roles": sum(cats.values()),
                  "categories": dict(sorted(cats.items(), key=lambda kv: -kv[1]))}
                 for lab, cats in days[date].items()],
    }
