import { Link, useParams } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import Hls from 'hls.js'
import {
  ArrowLeft, Download, KeyRound, Loader2, Star,
} from 'lucide-react'
import { Container } from '@/components/ui/section'
import { Center, ErrorBox } from '@/components/ui/loading'
import {
  itemDetails, media, pickStream, streamQuality, fmtSize,
  type MovieItem, type StreamEntry, type DownloadEntry,
} from '@/lib/api'
import {
  hasHostifyKey, hostifyMatch, pickOffer, resolveOffer,
  isSaved, toggleSaved, onHostifyKeyChange,
  type Offer, type HostifyMatch,
} from '@/lib/hostify'
import { cn } from '@/lib/cn'

/**
 * Hybrid watch page:
 *  - ALL metadata (poster, synopsis, cast, seasons/episodes, ratings) = MovieBox
 *  - STREAM + DOWNLOAD media = Hostify (matched by title), MovieBox as fallback
 *    only when a title has no Hostify counterpart.
 */
export function WatchPage() {
  const { id } = useParams({ from: '/watch/$id' })
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['details', id],
    queryFn: () => itemDetails(id, undefined),
  })

  const [season, setSeason] = useState(0)
  const [episode, setEpisode] = useState(0)
  const [connected, setConnected] = useState(hasHostifyKey())
  const [saved, setSaved] = useState(() => isSaved(id))

  useEffect(() => onHostifyKeyChange(() => setConnected(hasHostifyKey())), [])

  const m: MovieItem | undefined = data?.subject
  const dp = m?.detailPath ?? ''

  // ── MovieBox media (fallback source) ──────────────────────────────
  const mbMedia = useQuery({
    queryKey: ['media', id, dp, season, episode],
    queryFn: () => media(id, dp, season, episode),
    enabled: !!m && dp !== '',
  })

  // ── Hostify source (primary stream + download) ────────────────────
  const [hf, setHf] = useState<HostifyMatch | null>(null)
  const [hfResolved, setHfResolved] = useState<{
    stream?: { url: string; isHls: boolean }
    download?: string
    busy?: boolean
    error?: string
  }>({})

  useEffect(() => {
    if (!m || !connected) { setHf(null); return }
    let alive = true
    setHf(null)
    hostifyMatch(m.title, m.releaseDate?.slice(0, 4)).then((res) => {
      if (!alive) return
      if (res) setHf(res)
    }).catch(() => { /* no hostify match → MovieBox fallback */ })
    return () => { alive = false }
  }, [m, connected])

  // Resolve the preferred Hostify offer into stream + download URLs.
  useEffect(() => {
    if (!hf || !hf.offers.length) return
    let alive = true
    const offer = pickOffer(hf.offers)
    if (!offer) { setHfResolved({}); return }
    setHfResolved((p) => ({ ...p, busy: true, error: undefined }))
    Promise.allSettled([
      resolveOffer(offer, 'stream', hf.hostifyId),
      resolveOffer(offer, 'download', hf.hostifyId),
    ]).then(([s, d]) => {
      if (!alive) return
      setHfResolved({
        stream: s.status === 'fulfilled' ? { url: s.value.url, isHls: s.value.isHls } : undefined,
        download: d.status === 'fulfilled' ? d.value.url : undefined,
        busy: false,
        error: s.status === 'rejected' ? s.reason?.message : undefined,
      })
    })
    return () => { alive = false }
  }, [hf])

  const videoRef = useRef<HTMLVideoElement>(null)

  // Player source: Hostify stream first, else MovieBox best stream.
  const hostStream = hfResolved.stream
  const mbStreams: StreamEntry[] = mbMedia.data?.stream?.data?.streams ?? []
  const mbStream = pickStream(mbStreams)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    let hls: Hls | null = null

    const useHost = !!hostStream
    const src = useHost ? hostStream!.url : mbStream?.url ?? mbStream?.streamUrl ?? ''
    if (!src) { video.removeAttribute('src'); video.load(); return }

    const isHls = useHost ? hostStream!.isHls : /\.m3u8($|\?)/i.test(src)
    if (isHls && Hls.isSupported()) {
      hls = new Hls()
      hls.loadSource(src)
      hls.attachMedia(video)
      hls.on(Hls.Events.MANIFEST_PARSED, () => video.play().catch(() => {}))
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) hls?.destroy()
      })
    } else {
      video.src = src
      video.play().catch(() => {})
    }
    return () => { if (hls) hls.destroy() }
  }, [hostStream, mbStream])

  if (isLoading) return <Center label="Loading…" />
  if (error || !data || !m) return <ErrorBox message="Couldn't load this title." onRetry={() => refetch()} />

  const seasons = data.resource?.seasons ?? []
  const isSeries = seasons.length > 0
  const sourceLabel = hostStream ? 'Hostify' : (mbStream ? 'MovieBox' : '—')

  const hostDownloads: { label: string; url: string; busy?: boolean }[] =
    hf?.offers.length
      ? hf.offers.map((o) => ({
          label: o.name ? `${o.quality} · ${o.name}` : o.quality,
          url: hfResolved.download ?? '',
        }))
      : []

  const mbDownloads: DownloadEntry[] = mbMedia.data?.downloads.data.downloads ?? []

  return (
    <Container className="py-8">
      <Link to="/" className="mb-5 inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to browse
      </Link>

      <div className="grid gap-6 md:grid-cols-[1fr_320px]">
        {/* Player + meta */}
        <div>
          <div className="overflow-hidden rounded-xl bg-black">
            <video
              ref={videoRef}
              controls
              playsInline
              className="aspect-video w-full bg-black"
            />
          </div>

          <div className="mt-4 flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="font-display text-2xl font-semibold tracking-tight">{m.title}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                {m.releaseDate && <span>{m.releaseDate}</span>}
                {m.genre && <span>{m.genre}</span>}
                {m.imdbRatingValue && (
                  <span className="inline-flex items-center gap-1">
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                    {m.imdbRatingValue}
                  </span>
                )}
                <span className="rounded-full bg-panel px-2 py-0.5 text-xs">{sourceLabel} source</span>
              </div>
              {m.description && <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">{m.description}</p>}
            </div>

            <div className="flex shrink-0 gap-2">
              <button
                onClick={() => { toggleSaved(id); setSaved(isSaved(id)) }}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm',
                  saved ? 'border-brand bg-brand/10 text-brand' : 'border-line bg-panel text-foreground',
                )}
              >
                <Star className={cn('h-4 w-4', saved && 'fill-brand text-brand')} /> Save
              </button>
            </div>
          </div>

          {/* Episode picker for series */}
          {isSeries && seasons.length > 0 && (
            <div className="mt-4 space-y-2">
              {seasons.map((s) => (
                <div key={s.se} className="rounded-lg border border-line bg-panel p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <button
                      onClick={() => { setSeason(s.se); setEpisode(0) }}
                      className={cn('text-sm font-medium', season === s.se && 'text-brand')}
                    >
                      Season {s.se}
                    </button>
                    <span className="text-xs text-muted">{s.maxEp ?? 0} episodes</span>
                  </div>
                  {season === s.se && (
                    <div className="flex flex-wrap gap-1.5">
                      {Array.from({ length: Number(s.maxEp ?? 0) }).map((_, i) => (
                        <button
                          key={i}
                          onClick={() => setEpisode(i)}
                          className={cn(
                            'h-8 w-8 rounded-md text-xs',
                            episode === i ? 'bg-brand text-brand-ink' : 'bg-ink text-foreground hover:bg-line',
                          )}
                        >
                          {i + 1}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Playback status / hostify note */}
          {hfResolved.busy && (
            <p className="mt-3 flex items-center gap-1.5 text-xs text-muted">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Preparing Hostify stream…
            </p>
          )}
          {!hostStream && !mbStream && (
            <p className="mt-3 text-xs text-muted">No playable stream available for this title yet.</p>
          )}
          {hf && !hostStream && hfResolved.error && (
            <p className="mt-3 text-xs text-amber-500">Hostify stream unavailable — falling back to MovieBox.</p>
          )}
        </div>

        {/* Downloads + sources */}
        <div className="space-y-5">
          <div>
            <h2 className="mb-2 text-sm font-semibold">Downloads</h2>
            {hostDownloads.length > 0 && (
              <div className="space-y-2">
                {hostDownloads.map((d, i) => (
                  <a
                    key={i}
                    href={d.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between rounded-lg border border-line bg-panel px-3 py-2.5 text-sm hover:border-brand"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Download className="h-4 w-4 text-brand" /> {d.label}
                    </span>
                    <span className="text-xs text-muted">Hostify</span>
                  </a>
                ))}
              </div>
            )}
            {mbDownloads.length > 0 && (
              <div className="mt-3 space-y-2">
                <p className="text-xs text-muted">MovieBox sources</p>
                {mbDownloads.map((dl, i) => (
                  <a
                    key={i}
                    href={dl.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between rounded-lg border border-line bg-panel px-3 py-2 text-sm hover:border-brand"
                  >
                    <span className="truncate">{streamQuality(dl)}{dl.size ? ` · ${fmtSize(dl.size)}` : ''}</span>
                    <span className="text-xs text-muted">{dl.source || dl.host || 'moviebox'}</span>
                  </a>
                ))}
              </div>
            )}
            {hostDownloads.length === 0 && mbDownloads.length === 0 && (
              <p className="text-sm text-muted">No downloads available.</p>
            )}
          </div>

          {/* Hostify connection note */}
          {!connected && (
            <div className="rounded-lg border border-line bg-panel p-3">
              <p className="flex items-center gap-1.5 text-xs text-muted">
                <KeyRound className="h-3.5 w-3.5" /> Add the Hostify API key (top-right) to unlock Hostify streaming &amp; downloads.
              </p>
            </div>
          )}
        </div>
      </div>
    </Container>
  )
}
