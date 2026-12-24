import { useEffect, useState } from 'react'
import { KeyRound, X } from 'lucide-react'
import {
  clearHostifyKey,
  getHostifyKey,
  hasHostifyKey,
  onHostifyKeyChange,
  setHostifyKey,
} from '@/lib/hostify'
import { cn } from '@/lib/cn'

export function ApiKeyModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [draft, setDraft] = useState('')
  const [has, setHas] = useState(hasHostifyKey())
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    const un = onHostifyKeyChange(() => {
      setHas(hasHostifyKey())
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    })
    return un
  }, [])

  useEffect(() => {
    if (open) setDraft(getHostifyKey())
  }, [open])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md rounded-2xl border border-line bg-panel p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute right-4 top-4 text-muted transition-colors hover:text-ink"
          aria-label="Close settings"
        >
          <X className="h-5 w-5" />
        </button>
        <h2 className="mb-1 flex items-center gap-2 text-lg font-semibold text-ink">
          <KeyRound className="h-5 w-5 text-brand" /> Hostify API
        </h2>
        <p className="mb-4 text-sm text-muted">
          Enter your <code className="rounded bg-panel-2 px-1 text-xs">x-api-key</code> (get one by
          signing in with GitHub on Hostify APIs). Kept in memory only — never saved to storage.
        </p>
        <input
          type="password"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Paste API key"
          className="mb-3 w-full rounded-lg border border-line bg-panel-2 px-4 py-3 text-sm text-ink outline-none transition-colors placeholder:text-muted/60 focus:border-brand"
        />
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => {
              setHostifyKey(draft)
              onClose()
            }}
            className="rounded-full bg-brand px-5 py-2 text-sm font-medium text-brand-ink transition-colors hover:opacity-90"
          >
            {saved ? 'Connected ✓' : 'Connect'}
          </button>
          <button
            onClick={() => {
              setHostifyKey('')
              setDraft('')
              onClose()
            }}
            className="rounded-full border border-line px-5 py-2 text-sm text-ink transition-colors hover:border-brand"
          >
            Clear
          </button>
        </div>
        <p className={cn('mt-3 text-xs', has ? 'text-brand' : 'text-muted')}>
          {has ? 'Key active for this session.' : 'No key set — streaming & downloads are disabled.'}
        </p>
      </div>
    </div>
  )
}
