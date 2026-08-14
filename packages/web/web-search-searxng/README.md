# @deepseek-ai/dsh-web-search-searxng

SearXNG-backed `WebSearchProvider` for the DeepSeek Harness web capability seam (`ctx.web`).
It lets a **fully local** Harness profile run live, untrusted web searches through a
self-hosted [SearXNG](https://docs.searxng.org/) metasearch instance — no third-party
search API key required.

## Why

The shipped DeepSeek (Anthropic **Messages** endpoint), Perplexity and Exa search
providers all talk to external, paid backends. A deployment that runs a **local** model
(e.g. DeepSeek-V4 behind a local vLLM) has no out-of-the-box search route: the local model
only generates, it cannot perform server-side retrieval.

SearXNG is the self-hosted answer: it aggregates dozens of upstream engines behind one
JSON API (`GET /search?q=...&format=json`). This provider maps that API onto the harness's
normalized `WebSearchSource` shape (url / title / snippet / publishedAt).

## Installing

Run a SearXNG instance and expose its JSON API where the provider can reach it.

```yaml
# docker-compose.yml
globals:
  - searxng
...
```

Enable the JSON format in SearXNG settings so this provider can consume it:

```yaml
# settings.yml
search:
  formats:
    - html
    - json
```

## Config

| Key | Default | Meaning |
|---|---|---|
| `baseURL` | `http://127.0.0.1:8888` | SearXNG root URL; `/search` is appended. |
| `numResults` | *(none)* | Default result cap. SearXNG has no per-request count control; the seam enforces `maxResults` truncation on return regardless. |

```yaml
# $DSH_HOME/settings.yaml
llm-deepseek:  # your local model, unchanged
  baseURL: http://127.0.0.1:8012/v1
web:
  searchProvider: searxng
web-search-searxng:
  baseURL: http://127.0.0.1:8888
```

## Behavior

- Sends `GET {baseURL}/search?q=<query>&format=json` with `redirect: 'error'`
  (defense-in-depth; the request carries no credentials).
- Maps `url`, `title`, `content` → snippet, and optional `publishedDate` → `publishedAt`.
- Drops results without a citeable URL; URL-only results are kept (title/snippet are optional
  per the seam contract).
- Returns no generated `content` (SearXNG aggregates, it does not synthesize an answer).
- HTTP/network/parse failures surface as `WEB_PROVIDER_ERROR`; aborts as `WEB_ABORTED`.

## Known Limitations and Deferred Work

- **No per-request result-count control.** SearXNG's JSON API has no `count` parameter, so the
  `numResults` config key is not enforced upstream; the harness `ctx.web` seam truncates via
  `maxResults` on return instead. A dedicated SearXNG engine/plugin to cap results per query
  is deferred.
- **Aggregation only — no synthesized answer.** This provider returns raw `url/title/snippet`
  hits; it never composes a reply. An answer-generation flow belongs in the agent loop, not here.
- **`publishedAt` is engine-dependent.** Many upstream engines omit a publication date, so the
  mapped `publishedAt` is frequently undefined; consumers must treat it as optional.
- **Result quality depends on configured upstream engines.** The provider passes queries through
  whatever engines the self-hosted SearXNG instance enables; bot/CAPTCHA policies of engines
  like Google/DDG can silently degrade recall. Tuning the engine set is an operator concern.
- **Requires a self-hosted SearXNG instance.** This package ships no bundled SearXNG; the
  operator must run one and expose its JSON API at `baseURL`.

## Security note

This is a **search** provider: the model never chooses the request target, so it does not
carry the SSRF surface of `@deepseek-ai/dsh-web-fetch-http` (which remains deliberately
unmounted in the base bundle). Keep the SearXNG instance bound to your trusted interfaces
(e.g. `127.0.0.1`), and route its upstream traffic through your network policy.

## Invariant companion

See `@deepseek-ai/dsh-web-search-exa` for the conventional no-op invariant companion
pattern this package mirrors.
