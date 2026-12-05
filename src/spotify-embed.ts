export const spotifyOrigin = 'https://open.spotify.com'

export interface SpotifyEmbedController {
  addListener(event: 'ready', listener: () => void): void
  play(): void
  destroy(): void
}

interface SpotifyIframeAPI {
  createController(
    element: HTMLElement,
    options: { url: string; width: string; height: number },
    onCreate: (controller: SpotifyEmbedController) => void,
  ): void
}

declare global {
  interface Window {
    onSpotifyIframeApiReady?: (api: SpotifyIframeAPI) => void
  }
}

let pending: Promise<SpotifyIframeAPI> | undefined

export function loadSpotifyEmbed(): Promise<SpotifyIframeAPI> {
  if (pending) return pending

  pending = new Promise<SpotifyIframeAPI>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = `${spotifyOrigin}/embed/iframe-api/v1`
    script.async = true

    const timeout = window.setTimeout(fail, 6000)
    function release() {
      window.clearTimeout(timeout)
      delete window.onSpotifyIframeApiReady
      script.removeEventListener('error', retryableFailure)
    }
    function fail() {
      release()
      script.remove()
      reject(new Error('Spotify iFrame API unavailable'))
    }
    function retryableFailure() {
      // Only a script that never loaded is safe to reload without a page refresh.
      pending = undefined
      fail()
    }

    window.onSpotifyIframeApiReady = api => {
      release()
      resolve(api)
    }
    script.addEventListener('error', retryableFailure, { once: true })
    document.head.append(script)
  })

  return pending
}
