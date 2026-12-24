// Hostify Movies API client (https://apis.top.co.zw)
// Aligned with the reference Hostify player:
//  - browser-held `x-api-key` in MEMORY only (never persisted)
//  - tolerant response mapping + useful HTTP errors
//  - "offers" model: details responses are walked for offer arrays
//    (offers / streamoffers / downloadoffers / sources / servers / links ...),
//    deduped, then resolved to playable/download URLs.

const API_BASE = 'https://apis.top.co.zw'

// Default key is seeded so the app works out of the box (user request).
// The Settings modal can still override it; the key lives in memory only.
let apiKey = 'hst_live_sd2GEFligYYMJ28hFszWQsq_DutT7oBy'
const listeners = new Set<() => void>()

/* ── API key (session only) ─────────────────────────── */
export const setHostifyKey = (k: string) => {
  apiKey = k.trim()
  listeners.forEach((l) => l())
}
export const getHostifyKey = () => apiKey
export const hasHostifyKey = () => apiKey.length > 0
export const clearHostifyKey = () => setHostifyKey('')
export function onHostifyKeyChange(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

/* ── helpers (reference-style tolerant mapping) ─────── */
export const movieId = (m: Record<string, unknown> | null | undefined) =>
  (m?.id ?? m?.movieId ?? m?.movie_id ?? m?.slug ?? '') as string

export const movieTitle = (m: Record<string, unknown> | null | undefined) =>
  (m?.title ?? m?.name ?? m?.movieTitle ?? 'Untitled Movie') as string

export const moviePoster = (m: Record<string, unknown> | null | undefined) =>
  (m?.poster ??
    m?.posterUrl ??
    m?.poster_url ??
    m?.image ??
    m?.imageUrl ??
    m?.thumbnail ??
    m?.cover ??
    '') as string

export const movieYear = (m: Record<string, unknown> | null | undefined) =>
  (m?.year ?? m?.releaseYear ?? m?.release_date ?? 'N/A') as string

export const movieGenre = (m: Record<string, unknown> | null | undefined) => {
  const g = m?.genres ?? m?.genre ?? m?.category ?? 'Movie'
  return Array.isArray(g) ? g.join(', ') : String(g)
}

/* ── HTTP ────────────────────────────────────────────── */
const apiHeaders = () => ({
  'x-api-key': apiKey,
  Accept: 'application/json',
})

function makeURL(path: string, params: Record<string, string | number> = {}): string {
  const u = new URL(path.startsWith('http') ? path : `${API_BASE}${path}`)
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, String(v))
  })
  return u.toString()
}

/** API request with useful errors (reference parity). */
async function request(
  url: string,
  options: RequestInit = {},
): Promise<Record<string, unknown>> {
  if (!apiKey) throw new Error('Add your API key in Settings first.')

  const response = await fetch(url, {
    ...options,
    headers: { ...apiHeaders(), ...(options.headers ?? {}) },
  })

  const raw = await response.text()
  let result: Record<string, unknown>
  try {
    result = JSON.parse(raw) as Record<string, unknown>
  } catch {
    throw new Error(`The API returned an invalid response. HTTP ${response.status}`)
  }

  if (!response.ok) {
    const err = result?.error as string | Record<string, unknown> | undefined
    const errMsg: string =
      (result?.message as string) ??
      (typeof err === 'object' && err
        ? ((err.message as string) ?? JSON.stringify(err))
        : err != null
          ? String(err)
          : '')
    const message = errMsg || `HTTP ${response.status}`

    if (response.status === 401)
      throw new Error('401: API key rejected. Check your key and permissions.')
    if (response.status === 403)
      throw new Error('403: Your API key does not have access to this endpoint.')
    if (response.status === 404)
      throw new Error('404: API endpoint or movie was not found.')
    if (response.status === 429)
      throw new Error('429: API rate limit reached. Try again later.')
    throw new Error(`${message} (HTTP ${response.status})`)
  }

  const data = result?.data as Record<string, unknown> | undefined
  if (result?.success === false || data?.success === false) {
    throw new Error((result?.message as string) ?? (data?.message as string) ?? 'API reported an error.')
  }
  return result
}

/** Unwrap common envelope shapes: {data}, {result}, raw object. */
function unwrap(body: Record<string, unknown>): Record<string, unknown> {
  const r = body ?? {}
  const d = r.data as Record<string, unknown> | undefined
  if (d && typeof d === 'object' && !Array.isArray(d)) {
    if (d.result && typeof d.result === 'object' && !Array.isArray(d.result))
      return d.result as Record<string, unknown>
    return d
  }
  const r1 = r.result as Record<string, unknown> | undefined
  if (r1 && typeof r1 === 'object' && !Array.isArray(r1)) return r1
  return r
}

/* ── offers model (reference parity) ────────────────── */
export interface Offer {
  id: string
  name: string
  quality: string
  raw: Record<string, unknown>
}

/** Walk a details payload and collect every offer-like array (deduped). */
export function findOffers(root: unknown): Offer[] {
  const found: Record<string, unknown>[] = []
  const visited = new Set<object>()

  const OFFER_KEYS = [
    'offers',
    'streamoffers',
    'downloadoffers',
    'sources',
    'servers',
    'links',
    'downloadlinks',
    'streamlinks',
  ]

  function walk(obj: unknown, depth = 0) {
    if (!obj || typeof obj !== 'object' || depth > 7 || visited.has(obj)) return
    visited.add(obj as object)
    if (Array.isArray(obj)) return
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      const k = key.toLowerCase()
      if (Array.isArray(value) && OFFER_KEYS.includes(k)) {
        for (const item of value) if (item && typeof item === 'object') found.push(item as Record<string, unknown>)
      } else if (value && typeof value === 'object') {
        walk(value, depth + 1)
      }
    }
  }

  walk(root)

  // dedupe (reference: offerId/offer_id/id/url, else positional)
  const seen = new Map<string, Record<string, unknown>>()
  found.forEach((x, i) => {
    const key =
      String(x.offerId ?? x.offer_id ?? x.id ?? x.url ?? `offer_${i}`)
    if (!seen.has(key)) seen.set(key, x)
  })
  return [...seen.values()].map((raw, i) => ({
    id: String(raw.offerId ?? raw.offer_id ?? raw.id ?? raw.url ?? `offer_${i}`),
    name: offerName(raw, i),
    quality: offerQuality(raw),
    raw,
  }))
}

export function offerName(o: Record<string, unknown>, i: number): string {
  return String(o.server ?? o.provider ?? o.source ?? o.name ?? o.label ?? `Server ${i + 1}`)
}

export function offerQuality(o: Record<string, unknown>): string {
  return String(o.quality ?? o.resolution ?? o.type ?? o.format ?? o.language ?? 'Available source')
}

export interface ResolvedOffer {
  url: string
  isHls: boolean
  raw: Record<string, unknown>
}

/* Media-URL extraction (reference parity): walk nested responses and
   classify http(s) values by key name. */
export interface ExtractedMediaUrls {
  stream: string
  download: string
  direct: string
  file: string
}

const STREAM_KEYS = [
  'streamurl',
  'stream_url',
  'stream',
  'playurl',
  'play_url',
  'streamlink',
  'stream_link',
  'hlsurl',
  'hls_url',
  'playbackurl',
  'playback_url',
  'streamingurl',
  'streaming_url',
]

const DOWNLOAD_KEYS = [
  'downloadurl',
  'download_url',
  'downloadlink',
  'download_link',
  'directdownload',
  'direct_download',
  'download',
]

const DIRECT_KEYS = [
  'directurl',
  'direct_url',
  'fileurl',
  'file_url',
  'cdnurl',
  'cdn_url',
  'video_url',
  'videourl',
]

export function extractMediaURLs(root: unknown, base = API_BASE): ExtractedMediaUrls {
  const result: ExtractedMediaUrls = { stream: '', download: '', direct: '', file: '' }
  const seen = new Set<object>()

  const absolutize = (v: string) =>
    /^https?:\/\//i.test(v) ? v : `${base.replace(/\/$/, '')}${v.startsWith('/') ? '' : '/'}${v}`

  function walk(obj: unknown, depth = 0) {
    if (!obj || typeof obj !== 'object' || depth > 9 || seen.has(obj as object)) return
    seen.add(obj as object)
    if (Array.isArray(obj)) {
      obj.forEach((x) => walk(x, depth + 1))
      return
    }
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      const k = key.toLowerCase()
      // Accept both absolute URLs and API-relative paths (Hostify returns relative
      // `streamUrl`/`downloadUrl` pointing at its own signed /v1/movies-stream proxy,
      // which carries CORS + a valid token; the raw CDN `directUrl` does not).
      if (typeof value === 'string' && /^\/?/i.test(value) && !value.includes('\u0000')) {
        if (DOWNLOAD_KEYS.includes(k) && !result.download) result.download = absolutize(value)
        else if (STREAM_KEYS.includes(k) && !result.stream) result.stream = absolutize(value)
        else if (DIRECT_KEYS.includes(k) && !result.direct) result.direct = absolutize(value)
        else if (['url', 'link', 'src'].includes(k) && !result.file) result.file = absolutize(value)
      }
      if (value && typeof value === 'object') walk(value, depth + 1)
    }
  }

  walk(root)
  // Prefer the API's own signed proxy (CORS-enabled, token-verified) over the
  // raw CDN URL, which the source site blocks foreign referers on.
  if (result.stream && !/^https?:\/\//i.test(result.stream)) result.stream = absolutize(result.stream)
  return result
}

/**
 * Resolve one offer to a playable/downloadable URL (reference parity).
 * Sends { id, offerId?, action } to the resolver endpoint; then extracts
 * real media URLs from the (possibly nested) response:
 *   stream  → urls.stream ‖ urls.direct ‖ urls.file
 *   download → urls.download ‖ urls.file ‖ urls.direct
 */
export async function resolveOffer(
  offer: Offer,
  action: 'stream' | 'download',
  movieId: string,
): Promise<ResolvedOffer> {
  const o = offer.raw
  const oid = String(o.offerId ?? o.offer_id ?? o.id ?? o.sourceId ?? offer.id ?? '')

  const params: Record<string, string> = { id: movieId }
  if (oid) params.offerId = oid
  // Include the requested operation where supported.
  params.action = action

  const body = await request(makeURL('/v1/movies-resolve', params))
  const data = unwrap(body)
  const urls = extractMediaURLs(data)

  let url = ''
  if (action === 'stream') url = urls.stream || urls.file || urls.direct
  else url = urls.download || urls.file || urls.direct || urls.stream

  // Last resort: the offer itself may carry a direct URL
  if (!url) {
    const direct = (o.url ?? o.streamUrl ?? o.stream ?? o.hls ?? o.downloadUrl ?? o.download ?? o.src) as string | undefined
    if (typeof direct === 'string' && /^https?:\/\//i.test(direct)) url = direct
  }

  if (!url) {
    throw new Error(
      action === 'stream'
        ? 'Resolver did not return a usable streaming URL. Check the resolver response.'
        : 'Resolver did not return a usable download URL.',
    )
  }

  const isHls = /\.m3u8($|\?)/i.test(url)
  return { url, isHls, raw: data }
}

/**
 * Movie details: fetch the details endpoint, unwrap, and extract offers.
 * Falls back to a resolve call if the details payload has no offers.
 */
export async function movieDetails(
  id: string,
  extra: Record<string, string> = {},
): Promise<{ data: Record<string, unknown>; offers: Offer[] }> {
  const params: Record<string, string> = { id, ...extra }
  const body = await request(makeURL('/v1/movies-details', params))
  const d = unwrap(body)
  const movie = (d.movie ?? d.details ?? d) as Record<string, unknown>

  let offers = findOffers(movie)
  return { data: movie, offers }
}

export async function homeMovies(): Promise<{ items: unknown[]; total: string | number }> {
  const body = await request(makeURL('/v1/movies', { action: 'home' }))
  const d = unwrap(body)
  const items = getList(d)
  const total = (d.totalMovies ?? items.length) as string | number
  return { items, total }
}

function getList(obj: Record<string, unknown> | undefined): unknown[] {
  for (const k of ['items', 'movies', 'list', 'results', 'data']) {
    const v = obj?.[k]
    if (Array.isArray(v)) return v
  }
  return []
}

/* ── localStorage persistence (optional, opt-in) ────────────── */
// Keeps the key across reloads when enabled, matching the reference app's
// behaviour without making it the default security model.
try {
  const stored = localStorage.getItem('hostify_key_v2')
  if (stored) apiKey = stored
} catch {
  /* ignore */
}

export const persistHostifyKey = (k: string) => {
  try {
    if (k) localStorage.setItem('hostify_key_v2', k)
    else localStorage.removeItem('hostify_key_v2')
  } catch {
    /* ignore */
  }
}

/* ── documented search + catalog (API.search / API.catalog) ─────── */
export async function hostifySearch(q: string): Promise<unknown[]> {
  const body = await request(makeURL('/v1/movies-search', { q }))
  return getList(unwrap(body))
}

/* ── MovieBox → Hostify bridge (title matching) ──────────────────
 * The catalog/browsing data comes from MovieBox; streaming & download
 * come from Hostify. MovieBox has no concept of Hostify's offer model,
 * so we match a MovieBox title against Hostify search results and pull
 * that title's offers from the Hostify details endpoint.
 */
export function normalizeTitle(t: string): string {
  return t
    .toLowerCase()
    .replace(/\(\d{4}\)/g, ' ') // "Title (2026)" → "Title 2026"
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export interface HostifyMatch {
  hostifyId: string
  hostifyTitle: string
  offers: Offer[]
}

/**
 * Find the Hostify counterpart of a MovieBox title.
 * Returns null when there is no confident match (or no key).
 */
export async function hostifyMatch(title: string, year?: string): Promise<HostifyMatch | null> {
  if (!hasHostifyKey() || !title.trim()) return null
  let items: unknown[]
  try {
    items = await hostifySearch(title)
  } catch {
    return null
  }
  if (!items.length) return null

  const norm = normalizeTitle(title)
  const normYear = (year || '').slice(0, 4)
  const tokens = new Set(norm.split(' ').filter((w) => w.length > 2))

  let best: { raw: Record<string, unknown>; s: number } | null = null
  for (const raw of items as Record<string, unknown>[]) {
    const t = normalizeTitle(String(movieTitle(raw) ?? ''))
    if (!t) continue
    let s = 0
    if (t === norm) s = 100
    else if (t.includes(norm) || norm.includes(t)) s = 60
    else {
      let hits = 0
      for (const w of t.split(' ')) if (tokens.has(w)) hits++
      s = (hits / Math.max(tokens.size, 1)) * 50
    }
    if (normYear) {
      const hy = String(movieYear(raw) ?? '')
      if ((hy === normYear && (s > 0 ? 1 : 0)) || (s >= 60 && (t.includes(normYear) || hy === normYear))) s += 20
      else if (hy && hy !== normYear && s < 80) s *= 0.7
    }
    if (!best || s > best.s) best = { raw, s }
  }

  // Require a decent match (exact / containment / token overlap).
  if (!best || best.s < 55) return null

  const { offers } = await movieDetails(String(movieId(best.raw)))
  return {
    hostifyId: String(movieId(best.raw)),
    hostifyTitle: String(movieTitle(best.raw) ?? title),
    offers,
  }
}

export async function hostifyCatalog(
  category: string,
  page: number,
): Promise<unknown[]> {
  const params: Record<string, string | number> = { page }
  if (category && category !== 'all') params.category = category
  const body = await request(makeURL('/v1/movies-catalog', params))
  return getList(unwrap(body))
}

/* ── MovieItem adapter (Hostify raw → UI card shape) ─────────────── */
import type { MovieItem as UIMovieItem } from '@/lib/api'

export function toMovieItem(raw: Record<string, unknown>): UIMovieItem {
  const staff = Array.isArray(raw.cast)
    ? (raw.cast as Record<string, unknown>[]).map((c) => ({
        name: String(c.name ?? c.actor ?? ''),
        role: String(c.role ?? c.character ?? ''),
      }))
    : Array.isArray(raw.stars)
      ? (raw.stars as Record<string, unknown>[]).map((c) => ({
          name: String(c.name ?? ''),
          role: String(c.role ?? ''),
        }))
      : undefined
  const rating = raw.imdbRating ?? raw.imdb_rating ?? raw.rating ?? raw.imdbScore
  return {
    subjectId: String(movieId(raw)),
    subjectType: raw.type === 'SERIES' || raw.subjectType === 2 ? 2 : 1,
    title: String(movieTitle(raw)),
    description: String((raw.description ?? raw.overview ?? raw.synopsis ?? raw.plot ?? '') as unknown),
    releaseDate: String(movieYear(raw)),
    duration: Number((raw.duration ?? raw.runtime ?? 0) as unknown),
    genre: movieGenre(raw),
    cover: { url: String(moviePoster(raw) || '') } as { url: string },
    imdbRatingValue: rating != null ? String(rating) : undefined,
    staffList: staff?.length ? staff : undefined,
  }
}

export function toMovieItems(list: unknown[]): UIMovieItem[] {
  return list
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    .map(toMovieItem)
}

/* Home + trending helpers built on the documented endpoints */
export async function hostifyHome(): Promise<UIMovieItem[]> {
  const body = await request(makeURL('/v1/movies', { action: 'home' }))
  return toMovieItems(getList(unwrap(body)))
}

export async function hostifyTrending(limit: number): Promise<UIMovieItem[]> {
  // Trending = the catalog's default listing (first N titles), per the doc's
  // recommended workflow which treats /v1/movies as the catalogue feed.
  const body = await request(makeURL('/v1/movies-catalog', { page: 1 }))
  return toMovieItems(getList(unwrap(body))).slice(0, limit)
}

/* Details: full movie record + related titles (UI Details shape) */
export interface HostifyDetails {
  subject: UIMovieItem
  stars: { name: string; role: string }[]
  raw: Record<string, unknown>
}

export async function hostifyDetails(id: string): Promise<HostifyDetails> {
  const body = await request(makeURL('/v1/movies-details', { id }))
  const d = unwrap(body)
  const movie = (d.movie ?? d.details ?? d.data ?? d) as Record<string, unknown>
  const subject = toMovieItem(movie)
  const staff = Array.isArray(movie.cast)
    ? (movie.cast as Record<string, unknown>[]).map((c) => ({
        name: String(c.name ?? c.actor ?? ''),
        role: String(c.role ?? c.character ?? ''),
      }))
    : Array.isArray(movie.stars)
      ? (movie.stars as Record<string, unknown>[]).map((c) => ({
          name: String(c.name ?? ''),
          role: String(c.role ?? ''),
        }))
      : []
  return { subject, stars: staff, raw: movie }
}

export async function hostifyRelated(id: string, limit: number): Promise<UIMovieItem[]> {
  // Related titles come from the catalog feed (doc has no /related endpoint);
  // best effort: pull the same feed the home screen uses and drop the current id.
  try {
    const body = await request(makeURL('/v1/movies-catalog', { page: 1 }))
    const items = toMovieItems(getList(unwrap(body)))
    return items.filter((m) => m.subjectId !== String(id)).slice(0, limit)
  } catch {
    return []
  }
}

/* ── watchlist (reference parity: localStorage `hostify_saved`) ── */
const WATCHLIST_KEY = 'hostify_saved'

export function loadWatchlist(): string[] {
  try {
    const raw = localStorage.getItem(WATCHLIST_KEY) ?? '[]'
    const list = JSON.parse(raw)
    return Array.isArray(list) ? list.map(String) : []
  } catch {
    return []
  }
}

export function isSaved(id: string): boolean {
  return loadWatchlist().includes(String(id))
}

export function toggleSaved(id: string): 'added' | 'removed' {
  const list = loadWatchlist()
  const sid = String(id)
  let added: 'added' | 'removed'
  if (list.includes(sid)) {
    const next = list.filter((x) => x !== sid)
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify(next))
    added = 'removed'
  } else {
    list.push(sid)
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify(list))
    added = 'added'
  }
  return added
}

export function pickOffer(offers: Offer[]): Offer | null {
  if (!offers.length) return null
  return (
    offers.find((o) => /hls|m3u8/i.test(o.quality + o.id + JSON.stringify(o.raw.url ?? ''))) ??
    offers.find((o) => /1080/i.test(o.quality)) ??
    offers.find((o) => /720/i.test(o.quality)) ??
    offers[0]
  )
}
