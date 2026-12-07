import { useEffect, useState } from 'react'
import type { ArtistPortrait } from './types'

interface StageMedia {
  portrait?: ArtistPortrait
  spotifyId?: string
  isBand?: boolean
}

export function useStageMedia(artistId: string | undefined): StageMedia | undefined {
  const [result, setResult] = useState<StageMedia & { artistId: string }>()

  useEffect(() => {
    if (!artistId || artistId.startsWith('demo-')) return
    const id = artistId
    const controller = new AbortController()
    const { signal } = controller
    const deadline = Date.now() + 90_000
    let timer: number | undefined
    let retryDelay = 2_000

    function schedule(delay: number) {
      if (!signal.aborted && Date.now() < deadline) timer = window.setTimeout(refresh, delay)
    }

    async function refresh() {
      try {
        const response = await fetch(`/api/stage/${encodeURIComponent(id)}/portrait`, { signal })
        if (response.status >= 500 || response.status === 429) throw new Error('Stage media unavailable')
        if (!response.ok || signal.aborted) return
        const data: StageMedia & { status: string; resolving?: boolean } = await response.json()
        if (signal.aborted) return
        if (data.portrait || data.spotifyId || data.isBand === true) {
          setResult(current => ({
            artistId: id,
            portrait: data.isBand === true ? undefined : data.portrait ?? (current?.artistId === id ? current.portrait : undefined),
            spotifyId: data.spotifyId ?? (current?.artistId === id ? current.spotifyId : undefined),
            isBand: data.isBand === true || (current?.artistId === id && current.isBand === true),
          }))
        }
        retryDelay = 2_000
        if (data.status === 'pending' || data.resolving) schedule(retryDelay)
      } catch {
        schedule(retryDelay)
        retryDelay = Math.min(retryDelay * 2, 10_000)
      }
    }

    void refresh()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [artistId])

  return result?.artistId === artistId ? result : undefined
}
