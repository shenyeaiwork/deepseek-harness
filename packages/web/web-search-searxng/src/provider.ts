/**
 * `SearxngSearchProvider`: a `WebSearchProvider` backed by a self-hosted
 * SearXNG metasearch instance (`GET /search?q=...&format=json`). It maps each
 * result's `url`, `title`, `content` (snippet) and optional `publishedDate` to
 * the normalized source shape. No generated answer is returned (SearXNG
 * aggregates upstream results, it does not synthesize text), so `content` is
 * omitted.
 *
 * Unlike credential-bearing providers, SearXNG carries no secret in the
 * request, so HTTP redirects are still rejected (`redirect: 'error'`) purely
 * as defense-in-depth against an unexpected redirect to an unintended origin.
 *
 * @module @deepseek-ai/dsh-web-search-searxng/provider
 */

import { WebError } from '@deepseek-ai/dsh-web'
import type {
  WebSearchProvider,
  WebSearchRequest,
  WebSearchResult,
  WebSearchSource,
} from '@deepseek-ai/dsh-web'
import type { SearxngError, SearxngResponse, SearxngResult } from './types.ts'

/** Stable id this provider registers under. */
export const SEARXNG_PROVIDER_ID = 'searxng'

/** Default SearXNG instance URL; `/search` is the operation. */
export const SEARXNG_DEFAULT_BASE_URL = 'http://127.0.0.1:8888'

/** Attribution header sent on every request. Bump with the package version. */
const USER_AGENT = 'deepseek-harness/0.1.0'

/** Resolved provider options (the plugin's `apply` supplies constant defaults). */
export interface SearxngSearchProviderOptions {
  /** SearXNG root URL; `/search` is appended. */
  baseURL: string
  /** Default result count when a request carries no `maxResults`. */
  numResults?: number
}

/**
 * Map one SearXNG result to a normalized source. A result without a real URL
 * is dropped (there is no citeable target to return). Title, snippet
 * (`content`) and `publishedDate` are optional per the seam contract.
 *
 * @param result - one entry of SearXNG's `results[]`.
 * @returns the normalized source, or `undefined` when the entry has no URL.
 */
export function mapSearxngResult(result: SearxngResult): WebSearchSource | undefined {
  const url = result.url?.trim()
  if (url === undefined || url.length === 0) return undefined
  const snippet = result.content?.trim()
  return {
    url,
    ...(result.title != null && result.title.trim().length > 0 ? { title: result.title } : {}),
    ...(snippet !== undefined && snippet.length > 0 ? { snippet } : {}),
    ...(result.publishedDate != null && result.publishedDate.length > 0 ? { publishedAt: result.publishedDate } : {}),
  }
}

/**
 * Map a SearXNG response envelope to a normalized search result. Entries
 * without a citeable URL are dropped ({@link mapSearxngResult}).
 *
 * @param response - the parsed `GET /search?format=json` response body.
 * @returns the normalized result.
 */
export function mapSearxngResponse(response: SearxngResponse): WebSearchResult {
  const sources = (response.results ?? [])
    .map(mapSearxngResult)
    .filter((source): source is WebSearchSource => source !== undefined)
  // SearXNG returns no generated answer, so `content` is omitted. The web
  // service owns the final `maxResults` truncation, so `truncated` is false.
  return { sources, truncated: false }
}

/** The SearXNG-backed search provider; HTTP redirects fail as `WEB_PROVIDER_ERROR`. */
export class SearxngSearchProvider implements WebSearchProvider {
  readonly id = SEARXNG_PROVIDER_ID

  constructor(
    private readonly options: SearxngSearchProviderOptions,
  ) {}

  available(): boolean {
    return isValidBaseUrl(this.options.baseURL)
      && (this.options.numResults === undefined || isPositiveInteger(this.options.numResults))
  }

  async search(request: WebSearchRequest, signal?: AbortSignal): Promise<WebSearchResult> {
    // SearXNG has no per-request result-count control (it returns a fixed page
    // of results); the web service enforces `maxResults` truncation on return,
    // so no count is forwarded.
    const url = new URL(`${this.options.baseURL}/search`)
    url.searchParams.set('q', request.query)
    url.searchParams.set('format', 'json')

    let response: Response
    try {
      response = await fetch(url, {
        method: 'GET',
        redirect: 'error',
        headers: {
          'accept': 'application/json',
          'user-agent': USER_AGENT,
        },
        ...signal !== undefined ? { signal } : {},
      })
    } catch (error: unknown) {
      if (isAbortError(error)) throw new WebError('SearXNG search aborted', 'WEB_ABORTED', { cause: error })
      throw new WebError(`SearXNG search request failed: ${String(error)}`, 'WEB_PROVIDER_ERROR', { cause: error })
    }

    if (!response.ok) {
      const status = response.status
      let message = `SearXNG API error (HTTP ${status})`
      try {
        const parsed = await response.json() as SearxngError
        const detail = parsed.error ?? parsed.message
        if (detail !== undefined && detail.length > 0) message = detail
      } catch (error: unknown) {
        if (isAbortError(error)) throw new WebError('SearXNG search aborted', 'WEB_ABORTED', { cause: error })
      }
      throw new WebError(message, 'WEB_PROVIDER_ERROR')
    }

    try {
      const payload = await response.json() as SearxngResponse
      return mapSearxngResponse(payload)
    } catch (error: unknown) {
      if (isAbortError(error)) throw new WebError('SearXNG search aborted', 'WEB_ABORTED', { cause: error })
      throw new WebError(`SearXNG returned an unprocessable response body: ${String(error)}`, 'WEB_PROVIDER_ERROR', { cause: error })
    }
  }
}

/** True when `baseURL` parses as an absolute URL (a cheap local config check). */
function isValidBaseUrl(baseURL: string): boolean {
  return URL.canParse(baseURL)
}

/** True for a request limit that can be honored (a positive whole number). */
function isPositiveInteger(value: number): boolean {
  return Number.isInteger(value) && value > 0
}

/** True for a fetch/`AbortSignal` abort, surfaced as `WEB_ABORTED`. */
function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}
