"""Shared helpers for the fetch scripts."""
import datetime as dt
import io
import json
import os
import re
import time
import zipfile
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent.parent
CONFIG = ROOT / "config" / "labs.json"
SOURCES_DIR = ROOT / "data" / "sources"
HISTORY_DIR = ROOT / "data" / "history"
SITE_DATA = ROOT / "docs" / "data"

# The SEC asks for a contact in the User-Agent. Set SEC_USER_AGENT as a repo secret.
DEFAULT_UA = "lab-dashboard/1.0 (+https://github.com/jjohns2950/lab-dashboard)"


def load_config():
    with open(CONFIG) as f:
        return json.load(f)


def now_iso():
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()


def today():
    return dt.datetime.now(dt.timezone.utc).date()


def clean_header(value):
    """Collapse line breaks and repeated spaces, which are not allowed in HTTP headers."""
    return " ".join(str(value).split()) if value else None


def session(user_agent=None):
    s = requests.Session()
    s.headers["User-Agent"] = clean_header(user_agent) or DEFAULT_UA
    return s


_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(\.[\w-]+)+")


def redact(text):
    """Remove secret values and email addresses from text that may be written to the repo."""
    text = str(text)
    for secret in (os.environ.get("SEC_USER_AGENT") or "", os.environ.get("ECOS_API_KEY") or ""):
        for part in [secret, clean_header(secret) or ""] + secret.splitlines():
            part = part.strip()
            if len(part) >= 4:
                text = text.replace(part, "[redacted]")
    return _EMAIL.sub("[redacted email]", text)


def get(sess, url, params=None, tries=3, timeout=60):
    last = None
    for i in range(tries):
        try:
            r = sess.get(url, params=params, timeout=timeout)
            if r.status_code == 429 or r.status_code >= 500:
                last = RuntimeError(f"HTTP {r.status_code} for {url}")
                time.sleep(2 * (i + 1))
                continue
            r.raise_for_status()
            return r
        except requests.RequestException as e:
            last = e
            time.sleep(2 * (i + 1))
    raise last


def get_zip(sess, url):
    r = get(sess, url, timeout=120)
    return zipfile.ZipFile(io.BytesIO(r.content))


def match_lab(org, labs, field):
    """Return the lab id whose aliases in `field` match an organization string.

    Matching is case-insensitive on each comma-separated part of `org`, so
    "Google DeepMind,Google" matches Google and "DeepSeek,Peking University"
    matches DeepSeek.
    """
    if not org:
        return None
    parts = [p.strip().lower() for p in str(org).split(",")]
    for lab in labs:
        for alias in lab[field]:
            a = alias.lower()
            for p in parts:
                if p == a or p.startswith(a + " ") or (field == "arena_orgs" and a in p):
                    return lab["id"]
    return None


def write_json(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    with open(tmp, "w") as f:
        json.dump(obj, f, indent=1, sort_keys=False, default=str)
        f.write("\n")
    os.replace(tmp, path)


def source_block(name, url, license_, credit, as_of=None, notes=None):
    return {
        "name": name,
        "url": url,
        "license": license_,
        "credit": credit,
        "fetched_at": now_iso(),
        "as_of": as_of,
        "notes": notes,
    }
