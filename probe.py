import re, subprocess
def note(t, s):
    s = str(s).replace('%', '%25').replace('\r', '').replace('\n', '%0A')
    print(f"::notice title={t}::{s[:3500]}")
def curl(*a):
    r = subprocess.run(["curl", "-sL", "--max-time", "30", "-A", "lab-dashboard/1.0", "-c", "c", "-b", "c", "-w", "\n%{http_code} %{url_effective}", *a], capture_output=True, text=True, errors="replace")
    return f"exit {r.returncode} " + r.stdout
r = curl("https://tradedata.go.kr/robots.txt"); note("robots", r[:600])
h = curl("https://tradedata.go.kr/cts/index_eng.do"); note("index", h[:20] + h[-200:])
note("menu", "\n".join(sorted(set(re.findall(r"(?:openLnb|fn_\w+|goMenu|javascript:)[^\"<>]{0,110}", h))))[:3400])
note("urls", "\n".join(sorted(set(re.findall(r"[\w/.-]+\.do\b", h))))[:3400])
note("scripts", "\n".join(re.findall(r'src="([^"]+\.js[^"]*)"', h))[:3000])
for u in ("https://apis.data.go.kr/1220000/Itemtrade/getItemtradeList", "https://www.data.go.kr/en/data/15100475/openapi.do"):
    x = curl(u); note("other", x[:10] + x[-250:])
