"""SDK downloads: PyPI (via pypistats.org) and npm (via api.npmjs.org), last 7 days."""
from urllib.parse import quote

from .common import get, source_block

PYPI = "https://pypistats.org/api/packages/{pkg}/recent"
NPM = "https://api.npmjs.org/downloads/point/last-week/{pkg}"


def fetch(sess, cfg):
    rows = []
    npm_end = None
    for lab in cfg["labs"]:
        pypi = {}
        for p in lab["pypi"]:
            d = get(sess, PYPI.format(pkg=p)).json()["data"]
            pypi[p] = d["last_week"]
        npm = {}
        for p in lab["npm"]:
            d = get(sess, NPM.format(pkg=quote(p, safe="@"))).json()
            npm[p] = d["downloads"]
            npm_end = d.get("end") or npm_end
        rows.append({
            "lab": lab["id"],
            "pypi": pypi,
            "npm": npm,
            "pypi_week": sum(pypi.values()) if pypi else None,
            "npm_week": sum(npm.values()) if npm else None,
        })
    return {
        "source": source_block(
            "PyPI downloads (pypistats.org) and npm downloads (api.npmjs.org)",
            "https://pypistats.org/", "Free public data; no license published",
            "pypistats.org (PyPI BigQuery data) and npm, Inc.", npm_end,
            "Official SDK packages only, listed in config/labs.json. Last 7 days."),
        "rows": rows,
    }
