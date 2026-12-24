import { Link } from '@tanstack/react-router'
import { KeyRound, Menu, Search, X } from 'lucide-react'
import { useState } from 'react'
import { Container } from '@/components/ui/section'
import { ApiKeyModal } from '@/components/site/api-key-modal'
import { site } from '@/site'
import { cn } from '@/lib/cn'

export function Header() {
  const [open, setOpen] = useState(false)
  const [keyOpen, setKeyOpen] = useState(false)
  const links = [...site.nav]

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-canvas/85 backdrop-blur-md">
      <Container className="flex h-16 items-center justify-between gap-4">
        <Link to="/" className="flex items-center gap-2.5" aria-label={site.name} onClick={() => setOpen(false)}>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-brand-ink">
            <Search className="h-4 w-4" />
          </span>
          <span className="font-display text-lg font-semibold tracking-tight">{site.name}</span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
          {links.map((l) => (
            <Link key={l.href} to={l.href as '/' | '/search' | '/trending'} search={l.href === '/search' ? { q: '', type: 'MOVIES', page: 1 } : undefined}
              className="rounded-full px-3.5 py-2 text-sm font-medium text-muted transition-colors hover:bg-surface-2 hover:text-ink">
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setKeyOpen(true)}
            aria-label="Hostify API key settings"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-panel px-3 text-xs font-medium text-muted transition-colors hover:border-brand hover:text-ink"
          >
            <KeyRound className="h-3.5 w-3.5" /> API key
          </button>
          <button onClick={() => setOpen((o) => !o)} aria-label="Toggle menu" aria-expanded={open}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-line text-ink md:hidden">
            {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </Container>

      {open && (
        <div className="border-t border-line bg-canvas md:hidden">
          <Container className="flex flex-col py-2">
            {links.map((l) => (
              <Link key={l.href} to={l.href as '/' | '/search' | '/trending'} search={l.href === '/search' ? { q: '', type: 'MOVIES', page: 1 } : undefined}
                onClick={() => setOpen(false)}
                className={cn('rounded-lg px-3 py-2.5 text-sm text-ink hover:bg-surface-2')}>
                {l.label}
              </Link>
            ))}
          </Container>
        </div>
      )}

      <ApiKeyModal open={keyOpen} onClose={() => setKeyOpen(false)} />
    </header>
  )
}
