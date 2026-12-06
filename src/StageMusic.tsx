import { useEffect, useRef, useState } from 'react'
import { loadSpotifyEmbed, spotifyOrigin } from './spotify-embed'
import type { SpotifyEmbedController } from './spotify-embed'
import { spotifyStagePath } from './stage-media-picks'
import type { Artist } from './types'
import './stage-music.css'

const height = 80
const playerPermissions = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture'

function SpotifyPlayer({ path, artist, takeMusicIntent }: {
  path: string
  artist: Artist
  takeMusicIntent: (artistId: string) => boolean
}) {
  const container = useRef<HTMLDivElement>(null)
  const [useDirectEmbed, setUseDirectEmbed] = useState(false)
  const title = `Spotify player for ${artist.name}`
  const url = `${spotifyOrigin}/${path}?theme=0`

  useEffect(() => {
    const host = container.current
    if (useDirectEmbed || !host) return
    let active = true
    let controller: SpotifyEmbedController | undefined
    const placeholder = document.createElement('div')
    host.append(placeholder)

    void loadSpotifyEmbed().then(api => {
      if (!active) return
      api.createController(placeholder, { url, width: '100%', height }, embed => {
        if (!active) {
          embed.destroy()
          return
        }
        controller = embed
        const iframe = host.querySelector('iframe')
        if (iframe) iframe.title = title

        embed.addListener('ready', () => {
          if (active && takeMusicIntent(artist.id)) embed.play()
        })
      })
    }).catch(() => {
      if (active) setUseDirectEmbed(true)
    })

    return () => {
      active = false
      controller?.destroy()
      host.replaceChildren()
    }
  }, [artist.id, takeMusicIntent, title, url, useDirectEmbed])

  return useDirectEmbed
    ? <iframe src={`${spotifyOrigin}/embed/${path}?theme=0`} title={title} height={height}
        width="100%" allow={playerPermissions} allowFullScreen />
    : <div className="stage-music-player" ref={container} />
}

export default function StageMusic({ artist, takeMusicIntent }: {
  artist: Artist
  takeMusicIntent: (artistId: string) => boolean
}) {
  const path = spotifyStagePath(artist)
  return (
    <section className="stage-music" aria-label="Listen on stage">
      <h2>Listen on stage</h2>
      {path
        ? <SpotifyPlayer key={path} path={path} artist={artist} takeMusicIntent={takeMusicIntent} />
        : <a href={`${spotifyOrigin}/search/${encodeURIComponent(artist.name)}`} target="_blank" rel="noreferrer"
            aria-label={`Find this artist on Spotify: ${artist.name}`}>
            Find this artist on Spotify
          </a>}
    </section>
  )
}
