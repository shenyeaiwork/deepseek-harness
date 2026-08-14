/**
 * Wire types for the SearXNG search API (`GET /search?q=...&format=json`).
 * Types only — no runtime code. SearXNG returns a flat `results[]`; each entry
 * carries a URL, optional title, a `content` description/snippet, and an
 * optional `publishedDate`.
 *
 * SearXNG is a self-hosted metasearch engine, so this provider needs no API
 * key — authentication (if any) is enforced by the instance itself.
 *
 * @module @deepseek-ai/dsh-web-search-searxng/types
 */

/** One entry of SearXNG's flat `results[]`. */
export interface SearxngResult {
  url?: string
  title?: string
  content?: string
  publishedDate?: string
  engine?: string
  score?: number
  /** Engines that could not serve this result (rare; best-effort). */
  engines?: string[]
}

/** SearXNG's search response envelope (`format=json`). */
export interface SearxngResponse {
  query?: string
  results?: SearxngResult[]
  suggestions?: string[]
  unresponsive_engines?: string[]
}

/** SearXNG's error response envelope (best-effort; fields vary by failure). */
export interface SearxngError {
  error?: string
  message?: string
}
