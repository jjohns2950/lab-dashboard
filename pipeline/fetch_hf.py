"""Open-weight model downloads and likes on Hugging Face, summed over each lab's organizations.

API: https://huggingface.co/api/models?author=ORG (downloads = last 30 days)
"""
from .common import get, source_block

API = "https://huggingface.co/api/models"
PAGE_LIMIT = 1000
MAX_PAGES = 20


def _org_models(sess, org):
    params = {"author": org, "sort": "downloads", "direction": "-1", "limit": PAGE_LIMIT,
              "expand[]": ["downloads", "likes"]}
    url, out = API, []
    for _ in range(MAX_PAGES):
        r = get(sess, url, params=params)
        out.extend(r.json())
        nxt = r.links.get("next", {}).get("url")
        if not nxt:
            break
        url, params = nxt, None
    return out


def fetch(sess, cfg):
    rows = []
    for lab in cfg["labs"]:
        downloads = likes = n = 0
        top = None
        per_org = {}
        for org in lab["hf_orgs"]:
            models = _org_models(sess, org)
            per_org[org] = len(models)
            for m in models:
                d = m.get("downloads") or 0
                downloads += d
                likes += m.get("likes") or 0
                n += 1
                if top is None or d > top["downloads"]:
                    top = {"id": m.get("id"), "downloads": d}
        rows.append({
            "lab": lab["id"],
            "orgs": lab["hf_orgs"],
            "models_per_org": per_org,
            "models": n if lab["hf_orgs"] else None,
            "downloads_30d": downloads if lab["hf_orgs"] else None,
            "likes": likes if lab["hf_orgs"] else None,
            "top_model": top,
        })
    return {
        "source": source_block(
            "Hugging Face Hub API", "https://huggingface.co/docs/hub/api", "Free public data; no license published",
            "Hugging Face", None,
            "All public models under each lab's organizations (config/labs.json); downloads are the last 30 days."),
        "rows": rows,
    }
