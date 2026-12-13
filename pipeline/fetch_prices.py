"""Flagship API list prices from LiteLLM's open price file (MIT licensed).

https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json
"""
from .common import get, source_block

URL = "https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json"
PAGE = "https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json"


def fetch(sess, cfg):
    data = get(sess, URL, timeout=120).json()
    rows = []
    for lab in cfg["labs"]:
        hit = next((k for k in lab["price_keys"] if k in data), None)
        if not hit:
            rows.append({"lab": lab["id"], "key": None})
            continue
        d = data[hit]
        inp, out = d.get("input_cost_per_token"), d.get("output_cost_per_token")
        rows.append({
            "lab": lab["id"],
            "key": hit,
            "provider": d.get("litellm_provider"),
            "input_per_m": round(inp * 1e6, 4) if inp is not None else None,
            "output_per_m": round(out * 1e6, 4) if out is not None else None,
            "context_tokens": d.get("max_input_tokens"),
        })
    return {
        "source": source_block(
            "LiteLLM model price file", PAGE, "MIT", "BerriAI/litellm contributors", None,
            "Third-party price file, not the labs' own pricing pages. US$ per million tokens, standard tier."),
        "rows": rows,
    }
