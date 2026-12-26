# AI Lab Monitor

A static dashboard of capability, economics and use KPIs for eight AI labs (OpenAI, Anthropic, Google DeepMind, Meta, xAI, Mistral AI, DeepSeek, Alibaba). It is built from free public data, openly licensed except where the table says otherwise, and refreshed daily by scripts in GitHub Actions. No AI agent fetches or edits the data.

The site is `docs/` (served by GitHub Pages from the `main` branch, `/docs` folder). It reads one file, `docs/data/kpis.json`, and shows one view at a time, chosen by the address: `#overview`, `#capability`, `#compare-<measure>`, `#spending`, `#hardware`, `#numbers`, `#sources` and a page per lab, such as `#lab-anthropic`.

Every measure on the page is one entry in `MEASURES` in `docs/app.js`. To swap a benchmark, change its entry there and in `BENCHMARKS` in `pipeline/fetch_epoch.py`; the Compare view, lab pages, table and CSV follow. `TILE_ROWS` sets the small figures on the lab tiles.

Every chart is drawn through `zoomChart` in `docs/app.js`, which handles dragging, pinching, the zoom buttons and reset. A new chart needs only a draw function that returns its axes.

## KPIs and sources

| KPI | Source | License |
|---|---|---|
| Epoch Capabilities Index (best model per lab, with 90% credible interval; every scored model over time) | [Epoch AI benchmark data](https://epoch.ai/data) | CC BY 4.0 |
| APEX-Agents (Mercor's scores, collected by Epoch) | [Epoch AI benchmark data](https://epoch.ai/data) | CC BY 4.0 |
| Time behind the frontier; chance of one lab being ahead of another (both calculated) | [Epoch AI benchmark data](https://epoch.ai/data) | CC BY 4.0 |
| MirrorCode (Epoch's own runs) | [Epoch AI benchmark data](https://epoch.ai/data) | CC BY 4.0 |
| User preference: Arena text rating (style control, overall) | [lmarena-ai/leaderboard-dataset](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset) | CC BY 4.0 |
| Notable model releases, last 12 months | [Epoch AI models data](https://epoch.ai/data/ai-models) | CC BY 4.0 |
| Valuation, annualized revenue, equity raised (private labs) | [Epoch AI companies data](https://epoch.ai/data) | CC BY 4.0 |
| AI compute in use at year-end, with 90% range (estimate) | [Epoch AI chip users data](https://epoch.ai/data/ai-chip-users) | CC BY 4.0 |
| Open job postings (Anthropic and OpenAI) | [Epoch AI frontier lab hiring data](https://epoch.ai/data/frontier-lab-hiring) | CC BY 4.0 |
| Flagship API price per million tokens | [LiteLLM price file](https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json) | MIT |
| Flagship maximum input tokens | [LiteLLM price file](https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json) | MIT |
| Quarterly revenue, capex and operating cash flow of parents and backers; capex as a share of operating cash flow (calculated) | [SEC EDGAR XBRL company facts](https://www.sec.gov/search-filings/edgar-application-programming-interfaces) | Public domain |
| SDK downloads, last 7 days | [pypistats.org](https://pypistats.org/), [npm downloads API](https://github.com/npm/registry/blob/main/docs/download-counts.md) | No license published |
| Open-weight model downloads, last 30 days | [Hugging Face Hub API](https://huggingface.co/docs/hub/api) | No license published |
| Share of OpenRouter tokens, last 30 days (calculated) | [OpenRouter daily rankings dataset](https://openrouter.ai/api/v1/datasets/exports/README.md) | CC BY 4.0 |
| Share of U.S. businesses on Ramp that pay each lab, by month | [Ramp AI Index](https://ramp.com/data/ai-index) | No license published (© Ramp Business Corporation) |
| GPU rental prices: on-demand, spot and reserved by term (H100, H200, B200, B300) | [GetDeploying GPU rental price history](https://getdeploying.com/dataset/gpu-prices) | CC BY 4.0 |
| DRAM spot and contract prices | [TrendForce](https://www.trendforce.com/price/dram/dram_spot) | All rights reserved (© TrendForce) |
| Memory chip export price index, Japan, monthly | [Bank of Japan Time-Series Data Search](https://www.stat-search.boj.or.jp/index_en.html) | Free with credit, non-commercial (© Bank of Japan) |

Definitions and caveats:

- **Company figures** (valuation, revenue, equity raised) are compiled by Epoch from company statements and media reports. They are reported, not audited. For a lab that has listed (Anthropic, November 2026), valuation is its value at the IPO price and equity raised includes IPO proceeds. Valuations and revenue figures more than six months old show their date.
- **AI compute in use** is Epoch's model estimate, not a disclosure: the median and 90% range of the compute each lab was using at year-end, owned or rented, in H100 equivalents. The page uses the newest year-end that covers all five labs Epoch estimates. Google DeepMind and Meta Superintelligence Labs exclude their parents' other uses, and Epoch calls those splits rough. xAI is listed as SpaceXAI. Names are matched by `epoch_compute` in `config/labs.json`.
- **Open job postings** are calculated by summing Epoch's categories for each lab on the newest day available. Epoch collects them daily from the labs' careers sites and publishes them seven days late. One posting can cover more than one job. Labs are matched by `epoch_hiring` in `config/labs.json`.
- **API prices** come from a third-party price file, not the labs' own pricing pages. The flagship model for each lab is the first entry from `price_keys` in `config/labs.json` that exists in the file. `price_keys` lists only names for the same model, so if none is in the file the lab shows no price rather than an older model's. DeepSeek charges less off-peak: the file holds its peak rate, and its [pricing page](https://api-docs.deepseek.com/quick_start/pricing) gives off-peak as half that. DeepSeek's `deepseek-flash` name always points to its latest V4.1 Flash release.
- **Maximum input** is the input-token limit of the same flagship model, from the same file (`max_input_tokens`). A lab's advertised context window can be larger, because it may include output tokens. The file has no as-of date, so the page shows the date it was fetched.
- **SEC quarters**: 10-Q cash-flow lines are year-to-date, so single-quarter capex is often calculated as one year-to-date figure minus the previous one. The page marks these quarters as calculated.
- **Capex as % of operating cash flow** is calculated: capex divided by operating cash flow (`NetCashProvidedByUsedInOperatingActivities`), both summed over the latest four consecutive quarters. The table also gives single quarters, which swing with the seasons. No ratio is shown if an input is missing, the quarters are not consecutive or cash flow is not positive. It covers all capital spending, not only AI, and only cash paid, so assets acquired through leases are left out.
- **APEX-Agents** is Mercor's test of multi-step work in investment banking, consulting and corporate law. The score is Pass@1, the share of tasks passed on one attempt, read from `apex_agents_external.csv` in Epoch's download and never from Mercor's site. Epoch's license note covers its data as a whole and does not separately address scores collected from others. A single language model grades the test, and [Epoch's review](https://epoch.ai/benchmarks/apex-agents-1-1/review) rates it "Verified" while noting some scoring errors.
- **Time behind the frontier** is calculated: the months since any lab's model first matched the lab's best index score. The lab with the top score shows "Leader". Labs can tie, because the top score moves in steps. The range carries through the 90% interval of the lab's own score, not the uncertainty in the frontier.
- **Chance of being ahead** is calculated from the posterior draws Epoch publishes with the index (`eci_bootstraps.json`): the share of draws in which one lab's best model beats another lab's. The best model can differ between draws, so the figure is slightly different from comparing two named models. The page calls a pair too close to call below 95%.
- **Intervals** for APEX-Agents and MirrorCode are 90% intervals, calculated as the score plus or minus 1.645 published standard errors. Where a measure has intervals but no posterior draws, the page treats two labs as separated only if their gap exceeds the two half-intervals combined (root sum of squares). Mercor does not say what the ± on its APEX-Agents leaderboard means, and Epoch's file labels it a standard error. The pipeline reads it as a 95% margin (1.96 standard errors), because every value is larger than a standard error could be with 240 independent tasks.
- **Model matching.** Models that Epoch lists without an organization are not attributed to any lab. When several of a lab's models tie exactly on its best score, all are named, newest first. Runs where a fallback model answers filtered questions are left out.
- **Price against capability** compares the same model: the flagship's price with the flagship's own index score (`flagship_eci_name` in `config/labs.json`), which is not always the lab's best.
- **MirrorCode** is Epoch's test, built with METR, of rebuilding a whole program without its source code. The score is Epoch's own (`mean_score`): the share of attempts that pass every test, over 30 tasks tried three times each. Standard errors reach about 12 points, so small gaps are not meaningful.
- **Model access** (`eci.access`) is Epoch's own label for the model behind each lab's best index score, such as "API access" or "Limited access". A limited-access model is not open to all customers.
- **Hugging Face downloads** sum every public model under the organizations listed in `config/labs.json`, research organizations included (for Meta, `meta-llama` and `facebook`; for Alibaba, `Qwen` and `Alibaba-NLP`).
- **SDK downloads** count only the official packages listed in `config/labs.json`. DeepSeek has none.
- **Share of OpenRouter tokens** is calculated: a lab's prompt and completion tokens over the last 30 complete days, divided by all public tokens on OpenRouter. It covers OpenRouter traffic, not the whole market. OpenRouter names only each day's top 50 models and groups the rest as "other", so every share is a minimum, and a lab with no model in the top 50 shows "not in daily top 50" rather than 0%. Each provider counts tokens with its own tokenizer, so counts are not perfectly comparable. Labs are matched by `openrouter_orgs` in `config/labs.json`.
- **Business adoption rate** is Ramp's adoption rate: the share of U.S. businesses on Ramp with a payment to the lab in the month, by card, invoice or bank transfer. It covers Ramp customers, not all businesses, and misses free use and spending outside Ramp. A business can pay several labs, so shares do not add up to 100%. Ramp publishes each month in the middle of the next one. Its table does not list Google, Meta or Alibaba. The script reads the data embedded in the index page, so a page redesign can break it; the last good values then stay, marked "Stale". Labs are matched by `ramp_vendor` in `config/labs.json`.
- **GPU rental prices** are advertised prices per GPU per hour, not completed deals. Each is GetDeploying's median of the providers' own medians for the week. "Spot" is spare cloud capacity that the provider can take back, not a commodity spot price. Weeks and terms with fewer than five providers are left out. Reserved prices by term show what a buyer pays today to lock in capacity; they are not forward prices. GetDeploying's file holds 53 weeks, so the script keeps older weeks in `data/sources/gpu_prices.json`.
- **Memory prices** are TrendForce's session averages from its public page, each with its own date. The page has no public history, so the script keeps each day's value in `data/sources/trendforce.json` from its first run. The script reads the page's tables, so a page redesign can break it; the last good values then stay, marked "Stale".
- **Memory chip export price index** is Bank of Japan series `PRCG20_2300550006`: MOS memory integrated circuits, contract currency basis, 2020 = 100. It is what exporters in Japan charge, so a buyer's import duties are not in it. It covers all types of memory chip together; the split between DRAM and flash is not published. The API needs no key.

Not covered: exchange-traded GPU forward prices. CME's GPU rental futures were still under regulatory review on December 26, 2026.

Not covered: output speed and latency. [OpenRouter's benchmark exports](https://openrouter.ai/api/v1/datasets/exports/README.md) (CC BY 4.0) would allow a speed calculation, but on December 25, 2026 they had results for only two of the eight flagship models.

## How it updates

`.github/workflows/update.yml` runs daily at 18:23 UTC, on manual dispatch, and when the pipeline or config changes. It runs `python -m pipeline.run_all`, which:

1. Runs one fetcher per source (`pipeline/fetch_*.py`) and writes `data/sources/<name>.json`.
2. Checks each fetch for expected coverage (labs, rows, packages, organizations) before it replaces the last good file. If a source fails or fails the check, the last good file stays, the failure is recorded in `data/sources/_status.json`, and the page shows a "Stale" or "Missing" notice for that source. Error messages are scrubbed of secret values and email addresses before they are written.
3. Builds `docs/data/kpis.json` and appends the day's values to `data/history/kpis.csv`, so the dashboard keeps its own history.

The SEC requires a contact in the User-Agent. Set it as the repository secret `SEC_USER_AGENT` (for example `lab-dashboard name@example.com`).

## Run locally

```bash
pip install -r requirements.txt
SEC_USER_AGENT="lab-dashboard name@example.com" python -m pipeline.run_all
python -m http.server -d docs 8000   # then open http://localhost:8000
```

`python -m pipeline.run_all --only prices,downloads` runs a subset.

## Credits

Epoch AI, "Data on AI" (CC BY 4.0). APEX-Agents scores: Mercor, via Epoch AI. Arena (lmarena-ai) leaderboard dataset (CC BY 4.0). BerriAI/litellm contributors (MIT). U.S. Securities and Exchange Commission, EDGAR. pypistats.org. npm, Inc. Hugging Face. OpenRouter (openrouter.ai), daily rankings dataset, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); lab shares are calculated from it. Ramp AI Index (ramp.com/data/ai-index), copyright Ramp Business Corporation. GetDeploying, GPU rental price history, https://getdeploying.com/gpus, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). TrendForce, copyright TrendForce. Bank of Japan: this service uses the API provided by the "Bank of Japan Time-Series Data Search." The Bank of Japan does not guarantee the content of the service.
