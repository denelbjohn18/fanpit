import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent, FormEvent } from 'react'
import { ArrowUpRight, ImageSquare, X } from '@phosphor-icons/react'
import type { Entry } from './types'
import { parsePercentile, parseRank, readWrappedImage } from './ocr'
import type { CardStats } from './ocr'
import './card-dialog.css'

type ReadCard = Pick<Entry, 'artistName' | 'percentile' | 'rank'>
type CollectionCard = {
  artistName: string
  percentile: string
  rank: string
  artistUrl: string
  saved?: Entry
  error?: string
}

export type CardDialogProps = {
  name?: string | null
  nameLocked?: boolean
  artist?: { id: string, name: string }
  entry?: Entry
  initialFile?: File
  sharedStageId?: string
  onClose: () => void
  onSaved: (entry: Entry) => void
  onCollectionSaved: (entries: Entry[], complete: boolean) => void
}

const acceptedImageTypes = ['image/png', 'image/jpeg', 'image/webp']
const inputError = 'Choose a PNG, JPEG, or WebP screenshot under 12 MB.'
const unreadableError = 'We couldn’t read the image. Try a clear Wrapped artist card or My Top Artists image.'
const ambiguousError = 'More than one stage has this artist name. Open the correct stage and upload your screenshot from there.'
const ambiguousLinkError = 'More than one stage has this artist name. Paste the artist’s Spotify link to select the right stage.'

function identity(name: string) {
  return name.normalize('NFKC').toLowerCase()
}

function cleanArtistName(name: string) {
  return name.normalize('NFC').trim().replace(/\s+/gu, ' ')
}

function validArtistName(name: string) {
  return /[\p{L}\p{N}]/u.test(name) && Array.from(name).length <= 100
}

function readableCard(result: CardStats): ReadCard {
  const name = cleanArtistName(result.artistName ?? '')
  return {
    artistName: validArtistName(name) ? name : '',
    rank: result.rank !== null && Number.isInteger(result.rank) && result.rank > 0 && result.rank <= 1_000_000_000 ? result.rank : null,
    percentile: result.percentile !== null && result.percentile > 0 && result.percentile <= 100 ? result.percentile : null,
  }
}

async function saveCard(
  card: ReadCard & { name: string; artistId?: string; artistUrl?: string; sharedStageId?: string; preserveMissingStats?: boolean },
  signal: AbortSignal,
  entryId?: string,
) {
  const response = await fetch(entryId ? `/api/entries/${encodeURIComponent(entryId)}` : '/api/entries', {
    method: entryId ? 'PATCH' : 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...card, year: 2026 }),
    signal,
  })
  const result: { entry?: Entry; error?: string } = await response.json()
  if (response.ok && result.entry) return { entry: result.entry }
  const ambiguous = response.status === 409 && result.error?.startsWith('Choose the artist stage')
  const matchError = entryId || card.artistId ? ambiguousError : ambiguousLinkError
  return {
    error: ambiguous ? matchError : result.error || 'Your card couldn’t be saved. Try again in a moment.',
    blocked: response.status === 429 || response.status >= 500,
  }
}

export default function CardDialog({ name, nameLocked, artist, entry, initialFile, sharedStageId, onClose, onSaved, onCollectionSaved }: CardDialogProps) {
  const [step, setStep] = useState<'upload' | 'reading' | 'review'>(entry ? 'review' : initialFile ? 'reading' : 'upload')
  const [enteredName, setEnteredName] = useState<string>()
  const fanName = (nameLocked ? name : enteredName ?? entry?.name ?? name) ?? ''
  const [scan, setScan] = useState<ReadCard | null>(entry ?? null)
  const [collection, setCollection] = useState<CollectionCard[] | null>(null)
  const [spotifyArtistUrl, setSpotifyArtistUrl] = useState('')
  const [error, setError] = useState('')
  const [progress, setProgress] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [saving, setSaving] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const photoInput = useRef<HTMLInputElement>(null)
  const stepHeading = useRef<HTMLHeadingElement>(null)
  const readAbort = useRef<AbortController | null>(null)
  const saveAbort = useRef<AbortController | null>(null)
  const artistName = cleanArtistName(scan?.artistName ?? '')
  const artistId = entry && identity(entry.artistName) === identity(artistName) ? entry.artistId
    : artist && identity(artist.name) === identity(artistName) ? artist.id : undefined
  const showSpotifyLink = !entry && !artistId

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => {
      readAbort.current?.abort()
      saveAbort.current?.abort()
      element?.close()
    }
  }, [])

  useEffect(() => {
    stepHeading.current?.focus()
  }, [step])

  const scanScreenshot = useCallback(async (file: File) => {
    readAbort.current?.abort()
    setError('')
    setScan(null)
    setCollection(null)
    setSpotifyArtistUrl('')

    if (!acceptedImageTypes.includes(file.type) || file.size === 0 || file.size > 12_000_000) {
      setError(inputError)
      setStep('upload')
      return
    }

    const controller = new AbortController()
    readAbort.current = controller
    setProgress(0)
    setStep('reading')

    try {
      const result = await readWrappedImage(file, controller.signal, (value) => {
        if (!controller.signal.aborted) setProgress(value)
      })
      if (controller.signal.aborted) return

      if (result.kind === 'collection') {
        if (entry) {
          setScan(entry)
          setError('Use Add a stage to import your My Top Artists image.')
          setStep('review')
          return
        }
        setCollection(result.cards.map(readableCard).map(card => ({
          artistName: card.artistName,
          rank: String(card.rank ?? ''),
          percentile: String(card.percentile ?? ''),
          artistUrl: '',
        })))
        setStep('review')
        return
      }
      const card = readableCard(result.card)

      if (card.rank === null && card.percentile === null) {
        setError(unreadableError)
        setStep('upload')
        return
      }

      setScan(card)
      setStep('review')
    } catch {
      if (controller.signal.aborted) return
      setError(unreadableError)
      setStep('upload')
    }
  }, [entry])

  useEffect(() => {
    if (initialFile && !entry) void scanScreenshot(initialFile)
  }, [entry, initialFile, scanScreenshot])

  function dismiss() {
    dialog.current?.close()
    onClose()
  }

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    if (file) void scanScreenshot(file)
    event.currentTarget.value = ''
  }

  function dropFile(event: DragEvent<HTMLElement>) {
    event.preventDefault()
    setDragging(false)
    const file = event.dataTransfer.files[0]
    if (file) void scanScreenshot(file)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saveAbort.current || !scan) return

    const cleanName = fanName.trim()
    if (!cleanName) {
      setError('Enter a display name.')
      return
    }
    if (!validArtistName(artistName)) {
      setError('Enter the artist name printed on your card.')
      return
    }
    const artistUrl = showSpotifyLink ? spotifyArtistUrl.trim() : ''

    const controller = new AbortController()
    saveAbort.current = controller
    setSaving(true)
    setError('')
    try {
      const result = await saveCard({ ...scan, name: cleanName, artistName, artistId, artistUrl,
        sharedStageId: entry ? undefined : sharedStageId }, controller.signal, entry?.id)
      if (controller.signal.aborted) return
      if (!result.entry) {
        setError(result.error)
        return
      }
      dialog.current?.close()
      onSaved(result.entry)
    } catch {
      if (!controller.signal.aborted) setError('Your card couldn’t be saved. Try again in a moment.')
    } finally {
      saveAbort.current = null
      if (!controller.signal.aborted) setSaving(false)
    }
  }

  function editCollectionCard(index: number, change: Partial<CollectionCard>) {
    setCollection(current => current?.map((row, i) => i === index ? { ...row, ...change, error: undefined } : row) ?? null)
  }

  function finishCollection(entries: Entry[] = []) {
    dialog.current?.close()
    onCollectionSaved(entries, true)
  }

  async function submitCollection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saveAbort.current || !collection) return
    const cleanName = fanName.trim()
    if (!cleanName) {
      setError('Enter a display name.')
      return
    }

    const controller = new AbortController()
    saveAbort.current = controller
    setSaving(true)
    setError('')
    const updated = [...collection]
    const saved: Entry[] = []
    const artists = new Set(collection.flatMap(row => row.saved ? [identity(row.saved.artistName)] : []))
    try {
      // The first successful request can establish the cookie used by all the later cards.
      for (const [index, row] of collection.entries()) {
        if (row.saved) continue
        const name = cleanArtistName(row.artistName)
        const rank = parseRank(row.rank)
        const percentile = parsePercentile(row.percentile)
        const duplicate = artists.has(identity(name))
        const invalidStats = (row.rank.trim() && (rank === null || rank > 1_000_000_000)) ||
          (row.percentile.trim() && percentile === null)
        if (!validArtistName(name) || duplicate || invalidStats || (rank === null && percentile === null)) {
          const error = !validArtistName(name) ? 'Check this artist name.'
            : duplicate ? 'This artist already has a card in this upload.'
            : invalidStats ? 'Check the numbers you entered.'
            : 'Enter a Top Fan percentage or Global Fan rank to save this artist.'
          updated[index] = { ...row, error }
          continue
        }
        const selectedId = artist && identity(artist.name) === identity(name) ? artist.id : undefined
        const result = await saveCard({
          name: cleanName, artistName: name, rank, percentile, artistId: selectedId,
          artistUrl: row.artistUrl.trim(), sharedStageId, preserveMissingStats: true,
        }, controller.signal)
        if (controller.signal.aborted) return
        updated[index] = { ...row, saved: result.entry, error: result.error }
        if (result.entry) {
          artists.add(identity(result.entry.artistName))
          saved.push(result.entry)
        } else if (result.blocked) {
          break
        }
      }
    } catch {
      if (!controller.signal.aborted) setError('The connection was interrupted. Try saving the remaining stages again.')
    } finally {
      saveAbort.current = null
      if (!controller.signal.aborted) {
        setSaving(false)
        setCollection(updated)
        if (updated.every(row => row.saved)) finishCollection(saved)
        else if (saved.length) onCollectionSaved(saved, false)
      }
    }
  }

  const title = step === 'upload' ? 'Add your artist cards' : step === 'reading' ? 'Reading your cards'
    : entry ? 'Edit your card' : collection ? 'Review your top artists' : 'Review your card'
  const savedCount = collection?.filter(row => row.saved).length ?? 0

  return (
    <dialog
      className={collection ? 'card-dialog card-dialog--collection' : 'card-dialog'}
      ref={dialog}
      aria-labelledby="card-dialog-title"
      onCancel={(event) => { event.preventDefault(); if (!saving) dismiss() }}
      onClick={(event) => { if (!saving && event.target === event.currentTarget) dismiss() }}
    >
      <section className="card-dialog__panel">
        <header className="card-dialog__header">
          <h2 id="card-dialog-title" tabIndex={-1} ref={stepHeading}>{title}</h2>
          <button className="card-dialog__close" type="button" onClick={dismiss} aria-label="Close card dialog" disabled={saving}>
            <X size={24} aria-hidden="true" />
          </button>
        </header>
        <input className="card-dialog__file" ref={photoInput} type="file" accept={acceptedImageTypes.join(',')} onChange={chooseFile} />

        {step === 'upload' && <>
          {error
            ? <p role="alert" className="card-dialog__error">{error}</p>
            : <p className="card-dialog__intro">Use a 2026 Wrapped artist card or the My Top Artists image.</p>}
          <div
            className={`card-dialog__drop${dragging ? ' card-dialog__drop--active' : ''}`}
            onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={dropFile}
          >
            <button type="button" onClick={() => photoInput.current?.click()} className="card-dialog__choose">
              <ImageSquare size={32} weight="duotone" aria-hidden="true" />
              <strong className="card-dialog__ticket">{error ? 'Try another screenshot' : 'Choose screenshot'} <ArrowUpRight size={17} aria-hidden="true" /></strong>
              <span>Or drop it here</span>
            </button>
          </div>
          <p className="card-dialog__note">Your screenshot stays on this device.</p>
        </>}

        {step === 'reading' && <div className="card-dialog__reading">
          <p role="status">Reading the artist and fan stats on this device.</p>
          <progress value={progress || undefined} max={1} aria-label="Screenshot reading progress" />
        </div>}

        {step === 'review' && collection && <form onSubmit={submitCollection} className="card-dialog__form">
          <label>
            Display name
            <input value={fanName} onChange={event => setEnteredName(event.target.value)} autoComplete="off" placeholder="e.g. Mira" maxLength={36} required readOnly={nameLocked} disabled={saving || savedCount > 0} />
          </label>
          <p className="card-dialog__note">Check each artist and the numbers on their card. One fan stat is enough to save a stage.</p>
          <div className="card-dialog__artists">
            {collection.map((row, index) => <fieldset className="card-dialog__artist" key={index} disabled={saving || Boolean(row.saved)}>
              <legend>Artist {index + 1}{row.saved && ' · Saved'}</legend>
              <label>
                Artist name
                <input className="artist-name" value={row.artistName} onChange={event => editCollectionCard(index, { artistName: event.target.value, artistUrl: '' })}
                  autoComplete="off" maxLength={100} />
              </label>
              <label>
                Top Fan %
                <input value={row.percentile} onChange={event => editCollectionCard(index, { percentile: event.target.value })}
                  inputMode="decimal" placeholder="—" maxLength={24} />
              </label>
              <label>
                Global Fan #
                <input value={row.rank} onChange={event => editCollectionCard(index, { rank: event.target.value })}
                  inputMode="numeric" placeholder="—" maxLength={16} />
              </label>
              {(row.error === ambiguousLinkError || row.artistUrl) && <label className="card-dialog__artist-link">
                Spotify artist link
                <input value={row.artistUrl} onChange={event => editCollectionCard(index, { artistUrl: event.target.value })}
                  inputMode="url" autoComplete="off" placeholder="https://open.spotify.com/artist/…" maxLength={300} />
              </label>}
              {row.error && <p className="card-dialog__error">{row.error}</p>}
            </fieldset>)}
          </div>
          <p className="card-dialog__notice">Your display name and card stats appear on each artist’s stage.{nameLocked && ' Change your display name in Settings.'}</p>
          {savedCount > 0 && <p role="status" className="card-dialog__note">
            {savedCount} of {collection.length} stages saved. You can fill in the remaining details here or add a clearer card from My Festival later.
          </p>}
          {error && <p role="alert" className="card-dialog__error">{error}</p>}
          <div className="card-dialog__actions">
            {savedCount > 0
              ? <button type="button" className="card-dialog__text-button" onClick={() => finishCollection()} disabled={saving}>Go to My Festival</button>
              : <button type="button" className="card-dialog__text-button" onClick={() => photoInput.current?.click()} disabled={saving}>Replace screenshot</button>}
            <button type="submit" disabled={saving} className="card-dialog__ticket">
              {saving ? 'Saving…' : savedCount > 0 ? 'Save remaining stages' : 'Save stages'} <ArrowUpRight size={19} aria-hidden="true" />
            </button>
          </div>
        </form>}

        {step === 'review' && scan && <form onSubmit={submit} className="card-dialog__form">
          {!entry && <p className="card-dialog__note">Check these details against your screenshot.</p>}
          <label>
            Artist
            <input className="artist-name" value={scan.artistName} onChange={(event) => {
              const value = event.target.value
              if (identity(cleanArtistName(value)) !== identity(artistName)) setSpotifyArtistUrl('')
              setScan({ ...scan, artistName: value })
            }} autoComplete="off" maxLength={100} required disabled={saving} />
          </label>
          {showSpotifyLink && <label>
            Spotify artist link (optional)
            <input type="url" value={spotifyArtistUrl} onChange={(event) => setSpotifyArtistUrl(event.target.value)}
              autoComplete="off" placeholder="https://open.spotify.com/artist/…" maxLength={300} disabled={saving} />
          </label>}
          <dl className="card-dialog__stats">
            {scan.rank !== null && <div><dt>Global fan rank</dt><dd>#{scan.rank.toLocaleString()}</dd></div>}
            {scan.percentile !== null && <div><dt>Top fan</dt><dd>{scan.percentile.toLocaleString(undefined, { maximumSignificantDigits: 21 })}%</dd></div>}
          </dl>
          <label>
            Display name
            <input value={fanName} onChange={(event) => setEnteredName(event.target.value)} autoComplete="off" placeholder="e.g. Mira" maxLength={36} required readOnly={nameLocked} disabled={saving} />
          </label>
          <p className="card-dialog__notice">Your display name and card stats appear on this artist’s stage.{nameLocked && ' Change your display name in Settings.'}</p>
          {error && <p role="alert" className="card-dialog__error">{error}</p>}
          <div className="card-dialog__actions">
            <button type="button" className="card-dialog__text-button" onClick={() => photoInput.current?.click()} disabled={saving}>Replace screenshot</button>
            <button type="submit" disabled={saving} className="card-dialog__ticket">
              {saving ? 'Saving…' : entry ? 'Save changes' : 'Publish card'} <ArrowUpRight size={19} aria-hidden="true" />
            </button>
          </div>
        </form>}
      </section>
    </dialog>
  )
}
