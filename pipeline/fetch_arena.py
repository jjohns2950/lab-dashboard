"""Arena (formerly LMArena) text leaderboard with style control, from its Hugging Face dataset.

Dataset: https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset (CC BY 4.0)
"""
import io

import pandas as pd

from .common import get, match_lab, source_block

URL = ("https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/resolve/main/"
       "text_style_control/latest-00000-of-00001.parquet")
PAGE = "https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset"


def fetch(sess, cfg):
    labs = cfg["labs"]
    r = get(sess, URL, timeout=120)
    df = pd.read_parquet(io.BytesIO(r.content))
    df = df[df["category"] == "overall"]
    as_of = str(df["leaderboard_publish_date"].max()) if len(df) else None
    rows = []
    for rec in df.to_dict("records"):
        lab = match_lab(rec.get("organization"), labs, "arena_orgs")
        if not lab:
            continue
        rows.append({
            "lab": lab,
            "model": rec.get("model_name"),
            "organization": rec.get("organization"),
            "rating": float(rec["rating"]),
            "rating_lower": float(rec["rating_lower"]) if pd.notna(rec.get("rating_lower")) else None,
            "rating_upper": float(rec["rating_upper"]) if pd.notna(rec.get("rating_upper")) else None,
            "rank": int(rec["rank"]) if pd.notna(rec.get("rank")) else None,
            "votes": int(rec["vote_count"]) if pd.notna(rec.get("vote_count")) else None,
            "date": str(rec.get("leaderboard_publish_date")),
        })
    return {
        "source": source_block(
            "Arena text leaderboard (style control, overall)", PAGE, "CC BY 4.0",
            "Arena (lmarena-ai), leaderboard-dataset on Hugging Face", as_of,
            "Bradley-Terry rating with style control; rank is Arena's own rank across all models."),
        "total_models": int(len(df)),
        "rows": rows,
    }
