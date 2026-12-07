import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent, ReactElement } from 'react'
import { Link, NavLink, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, List, MagnifyingGlass, PencilSimple, Plus, Trash, X } from '@phosphor-icons/react'
import Arena from './Arena'
import { useStageMedia } from './artist-media'
import StageMusic from './StageMusic'
import Venue from './Venue'
import FestivalEntrance from './FestivalEntrance'
import { LandingDialog } from './LandingUtilities'
import type { LandingPanel } from './LandingUtilities'
import { MAIN_ENTRY_LIME, MAP_HEIGHT, MAP_STAGE_ANCHORS, MAP_WIDTH, STAGE_COLORS, STAGE_NAMES } from './map-art'
import { shareOrigin } from './site-origin'
import { loadSpotifyEmbed } from './spotify-embed'
import type { Artist, Entry, Festival, Stage } from './types'

const CardDialog = lazy(() => import('./CardDialog'))
const skipAnimationKey = 'fanpit:skip-entrance-animation'
const groundsColors = { '--main-entry-lime': MAIN_ENTRY_LIME } as CSSProperties
const demoArtists: Artist[] = [
  { id: 'demo-future', name: 'Future', count: 12 },
  { id: 'demo-sza', name: 'SZA', count: 12 },
  { id: 'demo-men-i-trust', name: 'Men I Trust', count: 12 },
  { id: 'demo-tyler', name: 'Tyler, the Creator', count: 12 },
  { id: 'demo-kaytranada', name: 'Kaytranada', count: 12 },
]

const sampleFans = [
  ['Maya', 0.01, 218], ['Dev', 0.06, 940], ['Andy', 0.05, 798], ['June', 0.15, 1711],
  ['Rae', 0.25, null], ['Isha', 0.9, null], ['Sam', 0.5, 4060], ['Nico', 0.06, null],
  ['Kit', 0.7, null], ['Drew', 0.09, 1070], ['Lou', 0.12, null], ['Jo', null, 2800],
] as const

function sampleStage(artist: Artist): Stage {
  const entries = sampleFans.map(([name, percentile, rank], index) => ({
    id: `${artist.id}-${index}`, artistId: artist.id, artistName: artist.name, name, percentile, rank,
    year: 2026, createdAt: '2026-12-02T12:00:00.000Z', avatarIndex: (index + 1) % 8,
  }))
  return { artist, entries, highlighted: [], nextCursor: null }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, options)
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new Error(typeof body?.error === 'string' ? body.error : 'Could not reach the festival. Try again.')
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

function artistIndex(id: string) {
  let hash = 0
  for (const char of id) hash = (hash * 31 + char.codePointAt(0)!) >>> 0
  return hash % STAGE_COLORS.length
}

function stageUrl(id: string) {
  return `/stage/${encodeURIComponent(id)}/2026`
}

function PanelNav() {
  const { pathname } = useLocation()
  return <div className="panel-nav">
    <nav className="main-nav" aria-label="Stage lineup">
      <NavLink to="/all-stages" end state={{ lineupOpen: true }}>All stages</NavLink>
      <NavLink to={pathname === '/' ? '/#grounds' : '/my-festival'} end state={{ lineupOpen: true }}>My Festival</NavLink>
    </nav>
  </div>
}

function SceneControls({ open, onToggle, backTo, backLabel }: {
  open: boolean, onToggle: () => void, backTo: string, backLabel: string,
}) {
  return <nav className="scene-controls" aria-label="Festival controls">
    <Link className="scene-back" to={backTo} aria-label={backLabel}>
      <ArrowLeft size={20} aria-hidden="true" />
    </Link>
    <button id="panel-toggle" className="scene-toggle" type="button" aria-controls="lineup-panel" aria-expanded={open}
      onClick={() => {
      onToggle()
      if (!open) window.requestAnimationFrame(() => {
        const panel = document.getElementById('lineup-panel')
        const target = panel?.querySelector<HTMLElement>('[data-route-heading]') ?? panel?.querySelector('a')
        target?.focus()
      })
    }}>
      {open ? <X size={18} aria-hidden="true" /> : <List size={18} aria-hidden="true" />}
      {open ? 'Close' : 'Lineup'}
    </button>
  </nav>
}

function FindStageButton({ onClick, addStage = false }: { onClick: () => void, addStage?: boolean }) {
  return <div className="moshpit-dock">
    <button id="find-stage" className="find-stage-button" type="button" onClick={onClick}>
      {addStage ? 'Add a stage' : 'Find my stage'}
      {addStage ? <Plus size={24} weight="bold" aria-hidden="true" /> : <ArrowRight size={24} weight="bold" aria-hidden="true" />}
    </button>
  </div>
}

function useDrawer(initialOpen: boolean) {
  const [open, setOpen] = useState(initialOpen)
  useEffect(() => {
    if (!open) return
    function close(event: KeyboardEvent) {
      const toggle = visible('panel-toggle')
      if (!toggle || event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open]')) return
      setOpen(false)
      toggle.focus()
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [open])
  return [open, setOpen] as const
}

type EnterStage = (event: MouseEvent<HTMLAnchorElement>, artist: Artist, color: number, slot: number) => void

interface GroundsProps {
  personal: boolean
  me: Festival
  revision: number
  justOpened: string | null
  lineupHandoff: boolean
  onLineupHandoff: () => void
  onAdd: () => void
  onEnter: EnterStage
  onReady: () => void
  onEdit: (entry: Entry) => void
  onRemove: (entry: Entry) => void
}

function Grounds({ personal, me, revision, justOpened, lineupHandoff, onLineupHandoff, onAdd, onEnter, onReady, onEdit, onRemove }: GroundsProps) {
  const location = useLocation()
  const [publicArtists, setPublicArtists] = useState<Artist[] | null>(null)
  const [searchRows, setSearchRows] = useState<Artist[] | null>(null)
  const [query, setQuery] = useState<string>(location.state?.lineupQuery ?? '')
  const [error, setError] = useState('')
  const [searchError, setSearchError] = useState('')
  const [panelOpen, setPanelOpen] = useDrawer(location.state?.lineupOpen ?? (personal && location.pathname !== '/'))
  const panelBody = useRef<HTMLDivElement>(null)
  const lineupHeading = useRef<HTMLHeadingElement>(null)
  const trimmed = query.trim()

  useEffect(() => {
    if (!personal || !lineupHandoff) return
    if (!panelOpen || query) {
      setPanelOpen(true)
      setQuery('')
      return
    }
    const frame = window.requestAnimationFrame(() => {
      panelBody.current?.scrollTo(0, 0)
      lineupHeading.current?.focus({ preventScroll: true })
      onLineupHandoff()
    })
    return () => window.cancelAnimationFrame(frame)
  }, [lineupHandoff, onLineupHandoff, panelOpen, personal, query, setPanelOpen])

  useEffect(() => {
    if (personal) return
    const controller = new AbortController()
    setError('')
    request<{artists: Artist[]}>('/api/artists', { signal: controller.signal })
      .then(result => setPublicArtists(result.artists))
      .catch(error => { if (!controller.signal.aborted) setError(error.message) })
    return () => controller.abort()
  }, [personal, revision])

  useEffect(() => {
    if (personal || !trimmed || publicArtists?.length === 0) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      request<{artists: Artist[]}>(`/api/artists?q=${encodeURIComponent(trimmed)}`, { signal: controller.signal })
        .then(result => setSearchRows(result.artists))
        .catch(error => { if (!controller.signal.aborted) setSearchError(error.message) })
    }, 180)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [personal, publicArtists, trimmed])

  const demo = !personal && publicArtists?.length === 0
  const mapped = personal
    ? me.entries.map(entry => ({ id: entry.artistId, name: entry.artistName, count: 0 }))
    : demo ? demoArtists : (publicArtists ?? [])
  const result = trimmed ? (demo || personal
    ? mapped.filter(artist => artist.name.toLocaleLowerCase().includes(trimmed.toLocaleLowerCase()))
    : searchRows ?? []) : mapped
  const anchors = mapped.slice(0, STAGE_NAMES.length)
  const hasLineup = personal && anchors.length > 0
  const singleStage = personal && anchors.length === 1
  const artistSearch = (
    <div className="stage-search">
      <MagnifyingGlass size={19} weight="bold" aria-hidden="true" />
      <input
        type="search"
        aria-label={personal ? 'Find an artist in your lineup' : 'Find an artist'}
        placeholder="Find an artist"
        value={query}
        onChange={event => {
          if (trimmed !== event.target.value.trim()) {
            setSearchRows(null)
            setSearchError('')
          }
          setQuery(event.target.value)
        }}
      />
    </div>
  )

  useEffect(() => {
    const loaded = personal || publicArtists !== null || error
    const searched = !trimmed || personal || demo || searchRows !== null || searchError || error
    if (loaded && searched) onReady()
  }, [personal, publicArtists, error, trimmed, demo, searchRows, searchError, onReady])

  return (
    <main id="main-content" tabIndex={-1} className="festival-page page-grounds" data-panel-open={panelOpen}
      data-has-lineup={hasLineup || undefined} aria-label={personal ? 'My Festival' : 'Festival grounds'} style={groundsColors}>
      <SceneControls open={panelOpen} onToggle={() => setPanelOpen(!panelOpen)}
        backTo={personal ? '/#festival-intro' : '/#grounds'} backLabel={personal ? 'Back to the festival entrance' : 'Back to your festival'} />
      <Venue stages={anchors} initialPan={location.state?.venuePan} justOpened={personal ? justOpened : null} onEnter={(event, artist, index) => onEnter(event, artist, index, index)} />
      <aside id="lineup-panel" className="festival-panel lineup-panel" data-open={panelOpen} inert={!panelOpen} aria-labelledby="festival-heading">
        <PanelNav />
        <div className="panel-body" ref={panelBody}>
          <div className="lineup-heading">
            <h1 id="festival-heading" ref={lineupHeading} data-route-heading tabIndex={-1} aria-describedby={hasLineup ? 'lineup-prompt' : undefined}>
              {personal ? 'Your lineup' : 'Festival grounds'}
            </h1>
            {hasLineup && <p id="lineup-prompt">{singleStage ? 'Find your spot in the crowd.' : 'Pick an artist to find your spot in the crowd.'}</p>}
          </div>
          {!personal && artistSearch}
          {demo && <p className="demo-note"><strong>Sample lineup</strong> · Explore a demo crowd</p>}
          {error && <p className="inline-error" role="status">{error}</p>}
          {personal && anchors.length === 0 && <p className="empty-lineup">Add a Wrapped artist card to open your first stage.</p>}
          {!personal && !error && publicArtists === null && <p className="empty-lineup" role="status">Opening the grounds…</p>}
          {!personal && trimmed && !error && searchError && <p className="inline-error" role="status">{searchError}</p>}
          {!personal && trimmed && !error && !searchError && publicArtists !== null && !demo && !searchRows && <p className="empty-lineup" role="status">Finding stages…</p>}
          {trimmed && !error && (demo || searchRows || (personal && mapped.length > 0)) && result.length === 0 && <p className="empty-lineup" role="status">No stages match that name.</p>}
          <ul className="stage-list">
            {result.map(artist => {
              const mappedIndex = anchors.findIndex(anchor => anchor.id === artist.id)
              const colorIndex = mappedIndex >= 0 ? mappedIndex : artistIndex(artist.id)
              const entry = personal ? me.entries.find(item => item.artistId === artist.id) : undefined
              const enterLabel = singleStage ? `Enter ${artist.name}’s stage` : undefined
              return (
                <li key={artist.id}>
                  <Link id={`lineup-stage-${artist.id}`} className="stage-row" aria-label={enterLabel} data-single-stage={singleStage || undefined}
                    data-stage-reveal={(personal && justOpened === artist.id) || undefined}
                    to={stageUrl(artist.id)} state={{ colorIndex }} onClick={event => onEnter(event, artist, colorIndex, mappedIndex)}>
                    <span className="stage-code" style={{ '--stage-color': STAGE_COLORS[colorIndex] } as CSSProperties} aria-hidden="true" />
                    <span className="stage-name">
                      <strong>{enterLabel ?? artist.name}</strong>
                      {mappedIndex >= 0 && <small className="stage-venue">{STAGE_NAMES[mappedIndex]}</small>}
                      <small>{entry
                        ? [entry.percentile != null && `Top ${entry.percentile}%`, entry.rank != null && `Global #${entry.rank.toLocaleString()}`].filter(Boolean).join(' · ')
                        : demo ? 'Sample crowd' : `${artist.count.toLocaleString()} ${artist.count === 1 ? 'fan' : 'fans'}`}</small>
                    </span>
                    <span className="stage-entry-action">{!singleStage && 'Enter stage'} <ArrowRight size={14} weight="bold" aria-hidden="true" /></span>
                  </Link>
                  {entry && (
                    <div className="manage-row">
                      <button id={`edit-stage-${entry.artistId}`} className="link-button" type="button" onClick={() => onEdit(entry)}><PencilSimple size={14} /> Edit</button>
                      <button className="link-button" type="button" onClick={() => onRemove(entry)}><Trash size={14} /> Remove</button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
          {personal && anchors.length === STAGE_NAMES.length && <p className="empty-lineup">All five stages are open.</p>}
          {personal && artistSearch}
        </div>
        <p className="festival-note">Fan-made for Wrapped 2026</p>
      </aside>
      {(!personal || anchors.length < STAGE_NAMES.length) && <FindStageButton onClick={onAdd} addStage={personal} />}
    </main>
  )
}

interface StageViewProps {
  me: Festival
  revision: number
  onAdd: (artist?: Artist, entry?: Entry) => void
  onBack: (event: MouseEvent<HTMLAnchorElement>) => void
  onReport: (id: string) => void
  announce: (message: string) => void
  onSettled: (artistId: string) => void
  takeMusicIntent: (artistId: string) => boolean
}

function StageView({ me, revision, onAdd, onBack, onReport, announce, onSettled, takeMusicIntent }: StageViewProps) {
  const { artistId = '' } = useParams()
  const [search, setSearch] = useSearchParams()
  const location = useLocation()
  const demoArtist = demoArtists.find(artist => artist.id === artistId)
  const demo = Boolean(demoArtist)
  const pins = [...new Set((search.get('pins') || '').split(',').filter(value => /^[a-z\d-]{1,96}$/i.test(value)))].slice(0, 5)
  const pinKey = pins.join(',')
  const [stage, setStage] = useState<Stage | null>(null)
  const [musicArtist, setMusicArtist] = useState<Artist | null>(null)
  const [extra, setExtra] = useState<Entry[]>([])
  const [resolvedPins, setResolvedPins] = useState<string | null>(null)
  const [extraCursor, setExtraCursor] = useState<string | null>(null)
  const [paged, setPaged] = useState(false)
  const [paging, setPaging] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const showCard = location.state?.showCard === true
  const spotlightId = location.state?.spotlightId as string | undefined
  const [panelOpen, setPanelOpen] = useDrawer(showCard)
  const epoch = useRef(0)
  const recordedShare = useRef<string | null>(null)
  const fromShare = search.get('via') === 'share'
  const own = me.entries.find(entry => entry.artistId === artistId)
  const urlColor = search.get('color')
  const suppliedIndex = location.state?.colorIndex ?? (urlColor !== null && /^\d$/.test(urlColor) ? Number(urlColor) : undefined)
  const colorIndex: number = typeof suppliedIndex === 'number' && STAGE_COLORS[suppliedIndex]
    ? suppliedIndex : demoArtist ? demoArtists.indexOf(demoArtist) : artistIndex(artistId)
  const color = STAGE_COLORS[colorIndex]

  useEffect(() => { setPanelOpen(showCard) }, [artistId, revision, setPanelOpen, showCard])

  useEffect(() => {
    epoch.current += 1
    setStage(null)
    setExtra([])
    setResolvedPins(null)
    setPaged(false)
    setPaging(false)
    setError('')
  }, [artistId, revision])

  useEffect(() => {
    if (demoArtist) {
      setStage(sampleStage(demoArtist))
      return
    }
    const controller = new AbortController()
    async function refresh(initial: boolean) {
      try {
        const query = new URLSearchParams()
        if (pinKey) query.set('pins', pinKey)
        if (initial && fromShare && recordedShare.current !== artistId) {
          query.set('visit', 'shared')
          recordedShare.current = artistId
        }
        const result = await request<Stage>(`/api/stage/${encodeURIComponent(artistId)}/2026?${query}`, { signal: controller.signal })
        if (!controller.signal.aborted) {
          setStage(result)
          setMusicArtist(result.artist)
          setResolvedPins(pinKey)
          setError('')
        }
      } catch (error) {
        if (initial && !controller.signal.aborted) setError(error instanceof Error ? error.message : 'Could not open this stage.')
      }
    }
    void refresh(true)
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh(false)
    }, 30_000)
    const resume = () => { if (document.visibilityState === 'visible') void refresh(false) }
    document.addEventListener('visibilitychange', resume)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [artistId, demoArtist, fromShare, pinKey, revision, retry])

  const livePins = !demo && resolvedPins === pinKey && stage?.artist.id === artistId
    ? pins.filter(id => stage.highlighted.some(entry => entry.id === id)) : pins

  function onPin(id: string) {
    const next = livePins.includes(id) ? livePins.filter(pin => pin !== id) : [...livePins, id]
    if (next.length > 5) {
      announce('You can compare up to five fans.')
      return
    }
    const params = new URLSearchParams(search)
    if (next.length) params.set('pins', next.join(','))
    else params.delete('pins')
    setSearch(params, { replace: true, state: { ...location.state, colorIndex } })
  }

  async function share(which: 'spot' | 'comparison' = 'spot') {
    if (!stage) return
    const url = new URL(stageUrl(artistId), shareOrigin(window.location.origin))
    const selected = which === 'spot'
      ? [...new Set([own?.id, ...livePins].filter((value): value is string => Boolean(value)))].slice(0, 5)
      : livePins
    url.searchParams.set('color', String(colorIndex))
    url.searchParams.set('via', 'share')
    if (selected.length) url.searchParams.set('pins', selected.join(','))
    if (navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(url.href)
        announce('Stage link copied.')
        return
      } catch {
        // Some browsers deny clipboard access even when the API is present.
      }
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: `${stage.artist.name} · fanPit`, url: url.href })
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    }
    window.prompt('Copy this stage link', url.href)
  }

  async function loadMore() {
    const cursor = paged ? extraCursor : stage?.nextCursor
    if (!cursor || paging) return
    setPaging(true)
    const current = epoch.current
    try {
      const result = await request<Stage>(`/api/stage/${encodeURIComponent(artistId)}/2026?cursor=${encodeURIComponent(cursor)}`)
      if (current !== epoch.current) return
      setExtra(previous => [...previous, ...result.entries])
      setPaged(true)
      setExtraCursor(result.nextCursor)
    } catch {
      if (current === epoch.current) announce('Could not load more fans. Try again.')
    } finally {
      if (current === epoch.current) setPaging(false)
    }
  }

  const currentStage = stage?.artist.id === artistId ? stage : null
  const media = useStageMedia(currentStage?.artist.id)
  const entries = currentStage ? [...new Map([...currentStage.entries, ...extra].map(entry => [entry.id, entry])).values()] : []
  const highlighted = currentStage ? [...new Map([
    ...currentStage.highlighted,
    ...entries.filter(entry => pins.includes(entry.id)),
    ...(own ? [own] : []),
  ].map(entry => [entry.id, entry])).values()] : []
  const canPage = Boolean(paged ? extraCursor : currentStage?.nextCursor)
  const arrived = currentStage !== null || Boolean(error)
  useEffect(() => {
    if (arrived) onSettled(artistId)
  }, [arrived, artistId, onSettled])
  const performer = demoArtist ?? (musicArtist?.id === artistId ? musicArtist : null)

  return (
    <main id="main-content" tabIndex={-1} className="festival-page page-stage" data-panel-open={panelOpen} aria-label={currentStage?.artist.name ?? demoArtist?.name ?? 'Artist stage'} style={{ '--stage-color': color } as CSSProperties}>
      <nav className="scene-controls" aria-label="Festival controls">
        <Link className="scene-back" to="/#grounds" aria-label="Back to the festival grounds" onClick={onBack}>
          <ArrowLeft size={20} aria-hidden="true" />
        </Link>
        <h1 className="scene-toggle arena-crowd-title">Crowd</h1>
      </nav>
      {currentStage ? (
        <Arena
          artist={currentStage.artist}
          portrait={media?.portrait ?? null}
          isBand={media?.isBand === true}
          entries={entries}
          highlighted={highlighted}
          ownId={own?.id}
          spotlightId={spotlightId}
          revision={revision}
          pins={livePins}
          onPin={onPin}
          onEdit={own ? () => onAdd(currentStage.artist, own) : undefined}
          onShare={share}
          onReport={demo ? () => announce('This is a sample card.') : onReport}
          onMore={canPage ? () => void loadMore() : undefined}
          loadingMore={paging}
          color={color}
          demo={demo}
          panelOpen={panelOpen}
          onPanelOpenChange={setPanelOpen}
        />
      ) : (
        <div className="stage-fallback">
          <h2>{error ? 'Stage unavailable' : 'Opening the stage…'}</h2>
          <div role="status">{error}</div>
          {error && <button className="button button-outline" type="button" onClick={() => { setError(''); setRetry(value => value + 1) }}>Try again</button>}
        </div>
      )}
      {performer && <StageMusic artist={media?.spotifyId ? { ...performer, spotifyId: media.spotifyId } : performer}
        takeMusicIntent={takeMusicIntent} />}
    </main>
  )
}

type Dialog = { artist?: Artist, entry?: Entry, initialFile?: File }
type Confirm = { action: 'remove', entry: Entry } | { action: 'report', id: string }
type Dive = {
  artistId: string
  origin: string
  color: number
  phase: 'approach' | 'cover' | 'reveal'
  camera?: CSSProperties
}

function visible(id: string) {
  const node = document.getElementById(id)
  return node?.getClientRects().length && !node.closest('[inert]') && getComputedStyle(node).visibility !== 'hidden' ? node : undefined
}

export default function App() {
  const [me, setMe] = useState<Festival>({ name: null, entries: [] })
  const [profileStatus, setProfileStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  const [landingPanel, setLandingPanel] = useState<LandingPanel | null>(null)
  const [skipAnimation, setSkipAnimation] = useState(() => {
    try { return localStorage.getItem(skipAnimationKey) === 'true' } catch { return false }
  })
  const [revision, setRevision] = useState(0)
  const [card, setCard] = useState<Dialog | null>(null)
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [confirmError, setConfirmError] = useState('')
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<string | ReactElement>('')
  const [justOpened, setJustOpened] = useState<string | null>(null)
  const [lineupHandoff, setLineupHandoff] = useState(false)
  const musicIntent = useRef<string | null>(null)
  const [dive, setDive] = useState<Dive | null>(null)
  const isDiving = dive !== null
  const navigate = useNavigate()
  const location = useLocation()
  const confirmRef = useRef<HTMLDialogElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const pendingArtist = useRef<Artist | undefined>(undefined)
  const pendingCollectionStage = useRef<string | null>(null)
  const lastPath = useRef(location.pathname)
  const focusFrom = useRef<string | null>(null)
  const returnFocus = useRef<string | null>(null)
  const finishLineupHandoff = useCallback(() => setLineupHandoff(false), [])
  const restoreGroundsFocus = useCallback(() => {
    if (!returnFocus.current) return false
    const control = visible(returnFocus.current)
    if (!control) return false
    returnFocus.current = null
    control.focus({ preventScroll: true })
    return true
  }, [])

  useEffect(() => {
    let active = true
    request<Festival>('/api/me').then(value => {
      if (!active) return
      setMe(value)
      setProfileStatus('ready')
    }).catch(() => { if (active) setProfileStatus('unavailable') })
    return () => { active = false }
  }, [revision])

  const takeMusicIntent = useCallback((artistId: string) => {
    if (musicIntent.current !== artistId) return false
    musicIntent.current = null
    return true
  }, [])

  useEffect(() => {
    if (!dive && musicIntent.current && location.pathname !== stageUrl(musicIntent.current)) musicIntent.current = null
  }, [dive, location.pathname])

  useEffect(() => {
    if (lastPath.current !== location.pathname) {
      focusFrom.current = lastPath.current
      lastPath.current = location.pathname
    }
    if (lineupHandoff) focusFrom.current = null
    if (dive || focusFrom.current === null) return
    const returningToGrounds = focusFrom.current.startsWith('/stage/') && ['/', '/my-festival', '/all-stages'].includes(location.pathname)
    returnFocus.current = returningToGrounds ? location.state?.returnControl ?? null : null
    const timer = window.setTimeout(() => {
      focusFrom.current = null
      if (returningToGrounds && location.state?.returnControl && (!returnFocus.current || restoreGroundsFocus())) return
      if (location.pathname === '/' && location.hash === '#festival-intro') return
      const target = visible('panel-toggle') ?? visible('main-content')
      target?.focus({ preventScroll: true })
    }, 0)
    return () => window.clearTimeout(timer)
  }, [dive, lineupHandoff, location.pathname, location.hash, location.state, restoreGroundsFocus])

  useEffect(() => {
    if (!isDiving) return
    const cancel = () => setDive(null)
    window.addEventListener('popstate', cancel)
    return () => window.removeEventListener('popstate', cancel)
  }, [isDiving])

  useEffect(() => {
    if (!dive) return
    const destination = stageUrl(dive.artistId)
    if (dive.phase === 'cover' && location.pathname === dive.origin) return
    const expected = dive.phase === 'approach' ? dive.origin : destination
    if (location.pathname !== expected) {
      setDive(null)
      return
    }
    const timer = window.setTimeout(() => {
      if (dive.phase === 'approach') {
        setDive({ ...dive, phase: 'cover' })
        navigate(destination, { state: { colorIndex: dive.color, fromGrounds: true } })
      } else if (dive.phase === 'cover') {
        setDive({ ...dive, phase: 'reveal' })
      } else {
        setDive(null)
      }
    }, dive.phase === 'approach' ? 480 : dive.phase === 'cover' ? 250 : 500)
    return () => window.clearTimeout(timer)
  }, [dive, location.pathname, navigate])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 4500)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (!justOpened) return
    const timer = window.setTimeout(() => setJustOpened(null), 2000)
    return () => window.clearTimeout(timer)
  }, [justOpened])

  useEffect(() => {
    const dialog = confirmRef.current
    if (confirm && dialog && !dialog.open) dialog.showModal()
  }, [confirm])

  const announce = useCallback((message: string | ReactElement) => setToast(message), [])
  const stageSettled = useCallback((artistId: string) => {
    setDive(current => current?.phase === 'cover' && current.artistId === artistId
      ? { ...current, phase: 'reveal' } : current)
  }, [])

  function rememberGrounds(control: string) {
    const panel = document.getElementById('lineup-panel')
    const scrollport = document.querySelector<HTMLElement>('[data-venue-scroller]')
    const view = {
      ...location.state,
      lineupOpen: panel?.dataset.open === 'true',
      lineupQuery: panel?.querySelector<HTMLInputElement>('input[type="search"]')?.value ?? '',
      venuePan: Number(scrollport?.dataset.pan ?? 0.5),
      returnControl: control,
    }
    // Store the view on the grounds history entry so browser Back restores it too.
    window.history.replaceState({ ...window.history.state, usr: view }, '', location.pathname === '/' ? '/#grounds' : location.pathname)
  }

  function backToGrounds(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
    if (location.state?.fromGrounds) {
      event.preventDefault()
      navigate(-1)
    }
  }

  function enterStage(event: MouseEvent<HTMLAnchorElement>, artist: Artist, color: number, slot: number) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.defaultPrevented) return
    event.preventDefault()
    if (dive) return
    const to = stageUrl(artist.id)
    musicIntent.current = artist.id
    void loadSpotifyEmbed().catch(() => {})
    rememberGrounds(event.currentTarget.id)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      navigate(to, { state: { colorIndex: color, fromGrounds: true } })
      return
    }
    const anchor = MAP_STAGE_ANCHORS[slot]
    const plane = document.querySelector('[data-venue-plane]')?.getBoundingClientRect()
    const camera = anchor && plane ? {
      '--camera-x': `${100 * anchor[0] / MAP_WIDTH}%`,
      '--camera-y': `${100 * anchor[1] / MAP_HEIGHT}%`,
      '--camera-dx': `${window.innerWidth / 2 - plane.left - plane.width * anchor[0] / MAP_WIDTH}px`,
      '--camera-dy': `${window.innerHeight / 2 - plane.top - plane.height * anchor[1] / MAP_HEIGHT}px`,
    } as CSSProperties : undefined
    setDive({ artistId: artist.id, origin: location.pathname, color, phase: 'approach', camera })
  }

  function add(artist?: Artist, entry?: Entry) {
    if (entry) {
      setCard({ entry })
      return
    }
    pendingArtist.current = artist?.id.startsWith('demo-') ? undefined : artist
    picker.current?.click()
  }

  function save(entry: Entry) {
    const existing = me.entries.some(item => item.id === entry.id)
    const moved = card?.entry && card.entry.artistId !== entry.artistId
    const artistName = <span className="artist-name">{entry.artistName}</span>
    const movedMessage = moved ? <>Card moved to {artistName}.</> : null
    setMe(previous => ({
      ...previous,
      name: entry.name,
      entries: previous.entries.some(item => item.id === entry.id)
        ? previous.entries.map(item => item.id === entry.id ? entry : item)
        : [...previous.entries, entry],
    }))
    setCard(null)
    setRevision(current => current + 1)
    if (location.pathname === '/' || location.pathname === '/my-festival') {
      if (!existing || moved) setJustOpened(entry.artistId)
      if (card?.entry) {
        announce(movedMessage ?? 'Card updated.')
        window.requestAnimationFrame(() => visible(`edit-stage-${entry.artistId}`)?.focus({ preventScroll: true }))
      } else {
        setToast('')
        setLineupHandoff(true)
      }
      return
    }
    const retained = location.pathname === stageUrl(entry.artistId) ? new URLSearchParams(location.search) : new URLSearchParams()
    const next = retained.toString()
    const destination = stageUrl(entry.artistId)
    const fromStage = location.pathname.startsWith('/stage/')
    if (!fromStage) rememberGrounds(card?.entry ? `edit-stage-${entry.artistId}` : 'find-stage')
    navigate(destination + (next ? `?${next}` : ''), {
      replace: fromStage,
      state: {
        colorIndex: location.pathname === destination ? location.state?.colorIndex ?? artistIndex(entry.artistId) : artistIndex(entry.artistId),
        fromGrounds: !fromStage || location.state?.fromGrounds === true,
        spotlightId: entry.id,
        showCard: entry.percentile === null,
      },
    })
    announce(movedMessage ?? (card?.entry ? 'Card updated.' : 'You’re in the crowd.'))
  }

  function saveCollection(entries: Entry[], complete: boolean) {
    if (entries.length > 0) {
      // Finishing a partial upload can send no entries, so keep the first new stage across attempts.
      pendingCollectionStage.current ??= entries.find(entry => !me.entries.some(existing => existing.id === entry.id))?.artistId ?? null
      setMe(previous => {
        const merged = new Map(previous.entries.map(entry => [entry.id, entry]))
        for (const entry of entries) merged.set(entry.id, entry)
        return { ...previous, name: entries[0].name, entries: [...merged.values()] }
      })
      setRevision(current => current + 1)
    }
    if (!complete) return
    setJustOpened(pendingCollectionStage.current)
    pendingCollectionStage.current = null
    setToast('')
    setLineupHandoff(true)
    setCard(null)
    navigate('/my-festival', { state: { lineupOpen: true } })
  }

  function openConfirm(next: Confirm) {
    setConfirmError('')
    setConfirm(next)
  }

  function changeSkipAnimation(value: boolean) {
    setSkipAnimation(value)
    try {
      if (value) localStorage.setItem(skipAnimationKey, 'true')
      else localStorage.removeItem(skipAnimationKey)
    } catch {
      // The preference still applies in this tab if the browser blocks storage.
    }
  }

  async function deleteMyData() {
    await request('/api/me', { method: 'DELETE' })
    setMe({ name: null, entries: [] })
    setProfileStatus('ready')
    setJustOpened(null)
    changeSkipAnimation(false)
    setRevision(current => current + 1)
  }

  async function renameProfile(name: string) {
    const updated = await request<Festival>('/api/me', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name }),
    })
    setMe(updated)
    setRevision(current => current + 1)
  }

  async function sendFeedback(message: string, submissionId: string) {
    await request('/api/feedback', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message, submissionId }),
    })
  }

  function closeConfirm() {
    confirmRef.current?.close()
    setConfirm(null)
  }

  async function applyConfirm() {
    if (!confirm || busy) return
    setBusy(true)
    setConfirmError('')
    try {
      if (confirm.action === 'remove') {
        await request(`/api/entries/${encodeURIComponent(confirm.entry.id)}`, { method: 'DELETE' })
        setMe(previous => ({ ...previous, entries: previous.entries.filter(entry => entry.id !== confirm.entry.id) }))
        setRevision(current => current + 1)
        announce('Card removed.')
      } else {
        await request(`/api/entries/${encodeURIComponent(confirm.id)}/report`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ reason: 'Please review this fan card.' }),
        })
        announce('Card reported.')
      }
      closeConfirm()
    } catch (error) {
      setConfirmError(error instanceof Error ? error.message : 'Could not complete the request.')
    } finally {
      setBusy(false)
    }
  }

  const groundsProps = {
    me, revision, justOpened, lineupHandoff, onLineupHandoff: finishLineupHandoff,
    onAdd: () => add(), onEnter: enterStage, onReady: restoreGroundsFocus,
    onEdit: (entry: Entry) => add(undefined, entry),
    onRemove: (entry: Entry) => openConfirm({ action: 'remove', entry }),
  }

  return (
    <>
      <div className="festival-shell" inert={isDiving} data-dive={dive?.phase} data-camera={dive?.camera ? '' : undefined} style={dive?.camera}>
        {location.pathname !== '/' && <a className="skip-link" href="#main-content">Skip to festival</a>}
        <Routes>
          <Route path="/" element={<FestivalEntrance skipAnimation={skipAnimation} onOpenPanel={setLandingPanel}>
            <Grounds key="grounds" personal {...groundsProps} />
          </FestivalEntrance>} />
          <Route path="/my-festival" element={<Grounds key="mine" personal {...groundsProps} />} />
          <Route path="/all-stages" element={<Grounds key="public" personal={false} {...groundsProps} />} />
          <Route path="/stage/:artistId/2026" element={<StageView key={location.pathname} onBack={backToGrounds} me={me} revision={revision} onAdd={add} onSettled={stageSettled} onReport={id => openConfirm({ action: 'report', id })} announce={announce} takeMusicIntent={takeMusicIntent} />} />
          <Route path="*" element={<main id="main-content" tabIndex={-1} className="stage-fallback"><h1>Stage not found</h1><Link to="/">Return to the festival grounds</Link></main>} />
        </Routes>
      </div>
      {dive && <div className="stage-clouds" data-phase={dive.phase} aria-hidden="true">
        <div className="cloud-bank cloud-bank-far" /><div className="cloud-bank cloud-bank-near" />
      </div>}
      <input ref={picker} hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={event => {
        const file = event.currentTarget.files?.[0]
        event.currentTarget.value = ''
        if (file) {
          pendingCollectionStage.current = null
          setCard({ artist: pendingArtist.current, initialFile: file })
        }
      }} />
      {card && <Suspense fallback={null}>
        <CardDialog initialFile={card.initialFile} name={me.name} nameLocked={me.nameLocked} artist={card.artist} entry={card.entry} sharedStageId={new URLSearchParams(location.search).get('via') === 'share' ? /^\/stage\/([^/]+)\/2026$/.exec(location.pathname)?.[1] : undefined} onClose={() => setCard(null)} onSaved={save} onCollectionSaved={saveCollection} />
      </Suspense>}
      {landingPanel && <LandingDialog panel={landingPanel} onClose={() => setLandingPanel(null)}
        profile={profileStatus === 'ready' ? me : profileStatus} skipAnimation={skipAnimation}
        onSkipAnimationChange={changeSkipAnimation} onSendFeedback={sendFeedback} onRename={renameProfile} onDelete={deleteMyData} />}
      {confirm && (
        <dialog ref={confirmRef} className="confirm-dialog" aria-labelledby="confirm-title" onCancel={event => { event.preventDefault(); if (!busy) closeConfirm() }}>
          <div className="confirm-heading">
            <h2 id="confirm-title">{confirm.action === 'remove' ? 'Remove this card?' : 'Report this card?'}</h2>
            <button className="icon-button" type="button" aria-label="Close" onClick={closeConfirm} disabled={busy}><X size={22} /></button>
          </div>
          <p>{confirm.action === 'remove'
            ? <>Your spot at the <span className="artist-name">{confirm.entry.artistName}</span> stage will be removed.</>
            : 'This sends the card to the festival operator for review.'}</p>
          {confirmError && <p className="inline-error" role="alert">{confirmError}</p>}
          <div className="confirm-actions">
            <button className="button button-outline" type="button" onClick={closeConfirm} disabled={busy}>Cancel</button>
            <button className="button button-primary" type="button" onClick={() => void applyConfirm()} disabled={busy}>{busy ? 'Working…' : confirm.action === 'remove' ? 'Remove card' : 'Report card'}</button>
          </div>
        </dialog>
      )}
      <div className={toast ? 'toast is-visible' : 'toast'} role="status">{toast}</div>
    </>
  )
}
