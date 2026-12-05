import { useId, useRef, useState } from 'react'
import { ArrowUpRight, MusicNote, Play, X } from '@phosphor-icons/react'
import type { ArtistMedia } from './artist-media'
import './stage-music.css'

export default function StageMusic({ media, artistName }: { media: ArtistMedia; artistName: string }) {
  const playerId = useId()
  const toggle = useRef<HTMLButtonElement>(null)
  const [openTrack, setOpenTrack] = useState<string | null>(null)
  const { track, portrait, status } = media
  const open = track !== null && openTrack === track.url
  const label = track ? 'Now playing' : status === 'loading' ? 'Finding a track…' : 'Music unavailable'
  const details = (
    <>
      <span className="stage-music__label">{label}</span>
      {track && <strong className="stage-music__title">{track.title}</strong>}
      <span className="stage-music__artist">{artistName}</span>
    </>
  )

  return (
    <div className="stage-music" onKeyDown={event => {
      if (event.key === 'Escape' && open) {
        event.stopPropagation()
        setOpenTrack(null)
        toggle.current?.focus()
      }
    }}>
      {track ? (
        <button ref={toggle} type="button" className="stage-music__sign" aria-expanded={open} aria-controls={playerId}
          aria-label={`${open ? 'Close' : 'Open'} player for ${track.title}`}
          onClick={() => setOpenTrack(open ? null : track.url)}>
          <span className="stage-music__icon" aria-hidden="true">{open ? <X size={17} /> : <Play size={16} weight="fill" />}</span>
          <span className="stage-music__details">{details}</span>
        </button>
      ) : (
        <div className="stage-music__sign" role="status">
          <span className="stage-music__icon" aria-hidden="true"><MusicNote size={17} /></span>
          <span className="stage-music__details">{details}</span>
        </div>
      )}

      {track && (
        <div className="stage-music__player" id={playerId} hidden={!open}>
          {open && (
            <>
              <iframe title={`Apple Music player for ${track.title}`} src={track.embedUrl}
                allow="autoplay; encrypted-media; fullscreen; clipboard-write"
                sandbox="allow-forms allow-popups allow-same-origin allow-scripts allow-storage-access-by-user-activation allow-top-navigation-by-user-activation" />
              <a href={track.url} target="_blank" rel="noreferrer">
                Open in Apple Music <ArrowUpRight size={14} aria-hidden="true" />
              </a>
            </>
          )}
        </div>
      )}

      {portrait && (
        <small className="stage-music__credit">
          <a href={portrait.sourceUrl} target="_blank" rel="noreferrer" title={`Photo by ${portrait.author}`}>
            Photo by {portrait.author}
          </a>
          <span aria-hidden="true"> · </span>
          <a href={portrait.licenseUrl} target="_blank" rel="noreferrer">{portrait.license}</a>
          <span> · cropped</span>
        </small>
      )}
    </div>
  )
}
