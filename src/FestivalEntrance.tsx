import { useId, useLayoutEffect, useRef } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import { ArrowDown } from '@phosphor-icons/react'
import { Link, useLocation } from 'react-router-dom'
import { LandingActions } from './LandingUtilities'
import type { LandingPanel } from './LandingUtilities'
import './festival-entrance.css'

const reducedMotion = '(prefers-reduced-motion: reduce)'

const cloudProfiles = {
  far: 'M-40 243C19 200 62 195 113 209C143 146 207 113 275 141C305 96 384 86 435 118C466 60 563 40 629 87C668 46 746 52 786 113C852 69 941 99 971 151C1031 119 1118 153 1144 206C1190 180 1241 199 1254 254C1240 340 1174 355 1102 337C1050 374 969 371 922 348C839 393 758 374 704 348C644 392 531 383 492 350C427 388 320 373 282 341C220 373 138 358 106 331C13 360-48 318-40 243Z',
  middle: 'M-51 216C21 173 78 176 130 210C161 132 248 107 317 151C350 70 446 42 519 96C562 42 630 44 678 94C720 68 790 84 820 144C901 113 976 145 995 207C1056 174 1143 208 1153 274C1224 297 1229 382 1165 423C1104 454 1033 441 990 410C929 458 824 440 773 399C712 428 629 415 590 382C533 431 438 422 388 379C316 426 217 397 183 357C109 412 7 378-42 324C-62 291-67 251-51 216Z',
  near: 'M5 254C22 198 71 179 130 201C138 119 214 73 297 101C333 34 427 22 488 82C546 22 646 39 688 111C737 77 822 90 859 146C940 112 1035 137 1056 227C1108 207 1174 221 1207 274C1265 367 1171 426 1078 408C1003 449 916 435 860 398C809 438 735 430 688 395C631 437 536 426 497 391C444 428 363 423 318 385C255 419 169 404 134 366C59 398-20 348 5 254Z',
} as const

function CloudBank({ layer }: { layer: keyof typeof cloudProfiles }) {
  const texture = useId()
  const outline = cloudProfiles[layer]
  return (
    <svg className={`festival-cloud festival-cloud-${layer}`} viewBox="0 0 1200 480" aria-hidden="true" focusable="false">
      <defs>
        <pattern id={texture} width="7" height="6" patternUnits="userSpaceOnUse">
          <circle cx="1.5" cy="1.5" r="1" fill="currentColor" />
          <circle cx="5" cy="4.5" r=".6" fill="currentColor" />
        </pattern>
      </defs>
      <path className="festival-cloud-shadow" d={outline} transform="translate(7 15)" />
      <path className="festival-cloud-paper" d={outline} />
      <path d={outline} fill={`url(#${texture})`} opacity=".24" />
      <path className="festival-cloud-creases" d="M59 277q58-20 108 20m31-88q49-38 108-16m109-51q44-19 77 9m107 70q66-26 118 14m114-10q43-20 92 15m119 61q49-14 94 10" />
    </svg>
  )
}

function easeBetween(value: number, start: number, end: number) {
  const progress = Math.max(0, Math.min(1, (value - start) / (end - start)))
  return progress * progress * (3 - 2 * progress)
}

export default function FestivalEntrance({ children, skipAnimation, onOpenPanel }: {
  children: ReactNode
  skipAnimation: boolean
  onOpenPanel: (panel: LandingPanel) => void
}) {
  const intro = useRef<HTMLElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const camera = useRef<HTMLDivElement>(null)
  const landing = useRef<HTMLDivElement>(null)
  const grounds = useRef<HTMLDivElement>(null)
  const arrivalAction = useRef<'guide' | 'skip'>(null)
  const focusOnArrival = useRef(false)
  const paint = useRef<() => void>(null)
  const { hash, key } = useLocation()

  useLayoutEffect(() => {
    const scene = track.current
    const viewport = camera.current
    const poster = intro.current
    const map = grounds.current
    if (!scene || !viewport || !poster || !map) return

    const motion = window.matchMedia(reducedMotion)
    let frame = 0
    let lastProgress = -1
    let landed = false
    function update() {
      frame = 0
      if (!scene || !viewport || !poster || !map) return
      const bounds = scene.getBoundingClientRect()
      const distance = bounds.height - viewport.offsetHeight
      const arrived = bounds.top < 2 - distance
      const progress = arrived ? 1 : Math.max(0, -bounds.top / distance)
      const rendered = skipAnimation || motion.matches ? Number(arrived) : progress
      if (rendered !== lastProgress) {
        const posterExit = easeBetween(rendered, 0.015, 0.27)
        const drop = easeBetween(rendered, 0.12, 1)
        viewport.style.setProperty('--poster-exit', String(posterExit))
        viewport.style.setProperty('--drop-progress', String(rendered))
        viewport.style.setProperty('--drop-fade', String(easeBetween(rendered, 0.64, 1)))
        viewport.style.setProperty('--sky-clear', String(easeBetween(rendered, 0.28, 0.86)))
        viewport.style.setProperty('--map-zoom', String(0.5 + 0.5 * drop))
        viewport.style.setProperty('--map-chrome', String(easeBetween(rendered, 0.96, 1)))
        poster.inert = posterExit >= 0.95
        lastProgress = rendered
      }
      map.inert = !arrived
      if (!arrived) {
        if (landed && bounds.top >= -1 && window.location.pathname === '/' && window.location.hash === '#grounds') {
          window.history.replaceState(window.history.state, '', '#festival-intro')
          landed = false
        }
        return
      }
      landed = true
      if (window.location.pathname === '/' && window.location.hash !== '#grounds') {
        window.history.replaceState(window.history.state, '', '#grounds')
      }
      if (focusOnArrival.current) {
        focusOnArrival.current = false
        map.focus({ preventScroll: true })
      }
    }

    function schedulePaint() {
      if (!frame) frame = window.requestAnimationFrame(update)
    }

    paint.current = update
    update()
    window.addEventListener('scroll', schedulePaint, { passive: true })
    window.addEventListener('resize', schedulePaint)
    motion.addEventListener('change', schedulePaint)
    return () => {
      window.removeEventListener('scroll', schedulePaint)
      window.removeEventListener('resize', schedulePaint)
      motion.removeEventListener('change', schedulePaint)
      window.cancelAnimationFrame(frame)
      paint.current = null
    }
  }, [skipAnimation])

  function goToGrounds(action: 'guide' | 'skip' | null) {
    const smooth = action === 'guide' && !skipAnimation && !window.matchMedia(reducedMotion).matches
    focusOnArrival.current = action !== null
    landing.current?.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'instant' })
    paint.current?.()
  }

  useLayoutEffect(() => {
    if (hash === '#grounds') {
      goToGrounds(arrivalAction.current)
      arrivalAction.current = null
    } else if (hash === '#festival-intro') {
      focusOnArrival.current = false
      track.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
      paint.current?.()
      intro.current?.focus({ preventScroll: true })
    }
  }, [hash, key])

  function requestLanding(event: MouseEvent<HTMLAnchorElement>, action: 'guide' | 'skip') {
    if (event.button !== 0 || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return
    if (window.location.hash !== '#grounds') {
      arrivalAction.current = action
      return
    }
    event.preventDefault()
    goToGrounds(action)
  }

  return (
    <>
      <Link className="skip-link" to="#grounds" replace={false} onClick={event => requestLanding(event, 'skip')}>Skip to festival map</Link>
      <div className="festival-drop" data-skip-animation={skipAnimation ? '' : undefined} ref={track}>
        <div id="grounds" ref={landing} className="festival-drop-landing" aria-hidden="true" />
        <div ref={camera} className="festival-drop-camera">
          <div className="festival-drop-map" ref={grounds} tabIndex={-1} role="region" aria-label="Festival grounds">{children}</div>
          <div className="festival-drop-sky" aria-hidden="true">
            <div className="festival-drop-haze" />
            <CloudBank layer="far" />
            <CloudBank layer="middle" />
            <CloudBank layer="near" />
          </div>
          <section id="festival-intro" ref={intro} tabIndex={-1} className="festival-intro" aria-labelledby="festival-intro-heading">
            <div className="intro-contours" aria-hidden="true">
              <span className="intro-contour-corner" />
              <span className="intro-contour-corner" />
              <span className="intro-contour-corner" />
              <span className="intro-contour-corner" />
            </div>
            <LandingActions onOpen={onOpenPanel} />
            <div className="intro-brand">
              <img src="/fanpit-entrance-logo.webp" alt="fanPit" width={457} height={480} />
            </div>
            <div className="intro-poster">
              <h1 id="festival-intro-heading">
                Your <span className="intro-wrapped-wordmark">
                  <img src="/wrapped-2026-artwork.webp" alt="2026 Wrapped" width={1050} height={320} />
                </span> top artists just became a <span className="intro-lineup">festival lineup</span>
              </h1>
              <p>Drop a card, unlock a stage, get in the mosh</p>
            </div>
            <Link className="intro-scroll-guide" to="#grounds" replace={false} onClick={event => requestLanding(event, 'guide')}>
              Scroll to the 2026 Wrapped festival map
              <ArrowDown size={22} weight="bold" aria-hidden="true" />
            </Link>
          </section>
        </div>
      </div>
    </>
  )
}
