import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent, FormEvent } from 'react'
import { ArrowUpRight, ImageSquare, X } from '@phosphor-icons/react'
import type { Entry } from './types'
import { readCardImage } from './ocr'
import './card-dialog.css'

type ReadCard = Pick<Entry, 'artistName' | 'percentile' | 'rank'>

export type CardDialogProps = {
  name?: string | null
  artist?: { id: string, name: string }
  entry?: Entry
  initialFile?: File
  sharedStageId?: string
  onClose: () => void
  onSaved: (entry: Entry) => void
}

const acceptedImageTypes = ['image/png', 'image/jpeg', 'image/webp']
const inputError = 'Choose a PNG, JPEG, or WebP screenshot under 12 MB.'
const unreadableError = 'We couldn’t read the card. Try a full, clear screenshot of your Wrapped artist card.'
const ambiguousError = 'More than one stage has this artist name. Open the correct stage and upload your screenshot from there.'
const ambiguousLinkError = 'More than one stage has this artist name. Paste the artist’s Spotify link to select the right stage.'

function identity(name: string) {
  return name.normalize('NFKC').toLowerCase()
}

function cleanArtistName(name: string) {
  return name.normalize('NFC').trim().replace(/\s+/gu, ' ')
}

export default function CardDialog({ name, artist, entry, initialFile, sharedStageId, onClose, onSaved }: CardDialogProps) {
  const [step, setStep] = useState<'upload' | 'reading' | 'review'>(entry ? 'review' : initialFile ? 'reading' : 'upload')
  const [enteredName, setEnteredName] = useState<string>()
  const fanName = enteredName ?? entry?.name ?? name ?? ''
  const [scan, setScan] = useState<ReadCard | null>(entry ?? null)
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
      const result = await readCardImage(file, controller.signal, (value) => {
        if (!controller.signal.aborted) setProgress(value)
      })
      if (controller.signal.aborted) return

      const artistName = cleanArtistName(result.artistName ?? '')
      const rank = result.rank !== null && Number.isInteger(result.rank) &&
        result.rank > 0 && result.rank <= 1_000_000_000 ? result.rank : null
      const percentile = result.percentile !== null && result.percentile > 0 &&
        result.percentile <= 100 ? result.percentile : null

      if (rank === null && percentile === null) {
        setError(unreadableError)
        setStep('upload')
        return
      }

      const recognizedName = /[\p{L}\p{N}]/u.test(artistName) && Array.from(artistName).length <= 100 ? artistName : ''
      setScan({ artistName: recognizedName, percentile, rank })
      setStep('review')
    } catch {
      if (controller.signal.aborted) return
      setError(unreadableError)
      setStep('upload')
    }
  }, [])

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
    if (!/[\p{L}\p{N}]/u.test(artistName) || Array.from(artistName).length > 100) {
      setError('Enter the artist name printed on your card.')
      return
    }
    const artistUrl = showSpotifyLink ? spotifyArtistUrl.trim() : ''

    const controller = new AbortController()
    saveAbort.current = controller
    setSaving(true)
    setError('')
    try {
      const response = await fetch(entry ? `/api/entries/${encodeURIComponent(entry.id)}` : '/api/entries', {
        method: entry ? 'PATCH' : 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          artistName,
          percentile: scan.percentile,
          rank: scan.rank,
          ...(artistId ? { artistId } : {}),
          ...(artistUrl ? { artistUrl } : {}),
          year: 2026,
          ...(sharedStageId && !entry ? { sharedStageId } : {}),
        }),
        signal: controller.signal,
      })
      const result: { entry?: Entry, error?: string } = await response.json()
      if (controller.signal.aborted) return
      if (!response.ok || !result.entry) {
        const failedMatch = response.status === 409 && result.error?.startsWith('Choose the artist stage')
        const matchError = showSpotifyLink ? ambiguousLinkError : ambiguousError
        setError(failedMatch ? matchError : result.error || 'Your card couldn’t be saved. Try again in a moment.')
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

  const title = step === 'upload' ? 'Add your artist card' : step === 'reading' ? 'Reading your card' : entry ? 'Edit your card' : 'Review your card'

  return (
    <dialog
      className="card-dialog"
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
            : <p className="card-dialog__intro">Use a screenshot of your 2026 Wrapped Top Artist Trading Card.</p>}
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
            <input value={fanName} onChange={(event) => setEnteredName(event.target.value)} autoComplete="off" placeholder="e.g. Mira" maxLength={36} required disabled={saving} />
          </label>
          <p className="card-dialog__notice">Your display name and card stats appear on this artist’s stage.</p>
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
