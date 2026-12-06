import { useEffect, useState } from 'react'
import type { ArtistPortrait } from './types'

export function useArtistPortrait(artistId: string): ArtistPortrait | null {
  const [result, setResult] = useState<{ artistId: string; portrait: ArtistPortrait }>()

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const deadline = Date.now() + 90_000
    let timer: number | undefined

    async function refresh() {
      try {
        const response = await fetch(`/api/stage/${encodeURIComponent(artistId)}/portrait`, { signal })
        if (!response.ok || signal.aborted) return
        const data: { status: string; portrait?: ArtistPortrait } = await response.json()
        if (signal.aborted) return
        if (data.status === 'ready' && data.portrait) setResult({ artistId, portrait: data.portrait })
        else if (data.status === 'pending' && Date.now() < deadline) {
          timer = window.setTimeout(refresh, 2_000)
        }
      } catch {
        // Keep the illustrated performer when portrait status is unavailable.
      }
    }

    if (!artistId.startsWith('demo-')) void refresh()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [artistId])

  return result?.artistId === artistId ? result.portrait : null
}
