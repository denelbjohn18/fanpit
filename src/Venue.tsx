import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowsHorizontal } from '@phosphor-icons/react'
import { Link } from 'react-router-dom'
import type { MouseEvent } from 'react'
import { drawPark, drawVenue, makeParkTexture, MAP_HEIGHT, MAP_SIGNS, MAP_WIDTH, STAGE_COLORS, STAGE_NAMES } from './map-art'
import type { Artist } from './types'

interface VenueProps {
  stages: Artist[]
  initialPan?: number
  justOpened?: string | null
  onEnter: (event: MouseEvent<HTMLAnchorElement>, artist: Artist, index: number) => void
}

export default function Venue({ stages, initialPan, justOpened, onEnter }: VenueProps) {
  const frame = useRef<HTMLDivElement>(null)
  const plane = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const terrain = useRef<HTMLCanvasElement>(null)
  // Frame the concourse and headliner before the visitor starts panning.
  const pan = useRef(
    typeof initialPan === 'number' && Number.isFinite(initialPan) ? Math.min(1, Math.max(0, initialPan)) : 0.61,
  )
  const [canPan, setCanPan] = useState(false)
  const openSlots = Math.min(stages.length, MAP_SIGNS.length)

  useLayoutEffect(() => {
    const surface = terrain.current
    const map = plane.current
    const scroller = frame.current
    const ctx = surface?.getContext('2d', { alpha: false })
    if (!surface || !map || !scroller || !ctx) return
    const texture = makeParkTexture(ctx)

    function paintTerrain() {
      if (!surface || !map || !ctx) return
      const area = surface.getBoundingClientRect()
      const venue = map.getBoundingClientRect()
      if (!area.width || !venue.width) return
      // The extra terrain is visible during the aerial approach. Cap its
      // backing store independently of the high-resolution stage illustration.
      const density = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(5_500_000 / (surface.clientWidth * surface.clientHeight)))
      const width = Math.max(1, Math.round(surface.clientWidth * density))
      const height = Math.max(1, Math.round(surface.clientHeight * density))
      if (surface.width !== width || surface.height !== height) {
        surface.width = width
        surface.height = height
      }
      const sceneWidth = area.width * MAP_WIDTH / venue.width
      const sceneHeight = area.height * MAP_HEIGHT / venue.height
      const x = (area.left - venue.left) * MAP_WIDTH / venue.width
      const y = (area.top - venue.top) * MAP_HEIGHT / venue.height
      ctx.setTransform(width / sceneWidth, 0, 0, height / sceneHeight, -x * width / sceneWidth, -y * height / sceneHeight)
      drawPark(ctx, texture, x - 1, y - 1, sceneWidth + 2, sceneHeight + 2)
    }

    paintTerrain()
    const observer = new ResizeObserver(paintTerrain)
    observer.observe(surface)
    observer.observe(map)
    observer.observe(scroller)
    scroller.addEventListener('scroll', paintTerrain, { passive: true })
    return () => {
      observer.disconnect()
      scroller.removeEventListener('scroll', paintTerrain)
    }
  }, [])

  useLayoutEffect(() => {
    const scroller = frame.current
    const map = plane.current
    if (!scroller || !map) return
    function fit() {
      if (!scroller) return
      const range = scroller.scrollWidth - scroller.clientWidth
      const pannable = range > 0 && window.getComputedStyle(scroller).overflowX === 'auto'
      setCanPan(pannable)
      if (pannable) scroller.scrollLeft = range * pan.current
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(scroller)
    observer.observe(map)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const element = canvas.current
    const ctx = element?.getContext('2d')
    if (!element || !ctx) return
    let active = true
    function paint() {
      if (!active || !element || !ctx) return
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      element.width = MAP_WIDTH * ratio
      element.height = MAP_HEIGHT * ratio
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      drawVenue(ctx, MAP_SIGNS.map((_, index) => index < openSlots))
    }
    paint()
    void document.fonts.ready.then(paint)
    return () => { active = false }
  }, [openSlots])

  return (
    <>
      <canvas ref={terrain} className="festival-terrain" aria-hidden="true" />
      {canPan && <div className="map-pan-hint" aria-hidden="true"><ArrowsHorizontal size={17} /> Swipe to explore</div>}
      <div className="venue-frame" ref={frame} role="region" aria-label="Festival map"
        aria-description={canPan ? 'Use the left and right arrow keys to pan.' : undefined}
        tabIndex={canPan ? 0 : undefined} data-venue-scroller data-pan={pan.current}
        onScroll={event => {
          const scroller = event.currentTarget
          const range = scroller.scrollWidth - scroller.clientWidth
          if (range <= 0) return
          pan.current = scroller.scrollLeft / range
          scroller.dataset.pan = String(pan.current)
        }}
        onKeyDown={event => {
          if (!canPan || event.target !== event.currentTarget || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return
          const scroller = event.currentTarget
          event.preventDefault()
          scroller.scrollLeft += scroller.clientWidth * (event.key === 'ArrowLeft' ? -.75 : .75)
        }}>
        <div className="venue" ref={plane} data-venue-plane>
          <canvas ref={canvas} aria-hidden="true" />
          {MAP_SIGNS.map(([x, y], index) => {
            const artist = stages[index]
            const venue = STAGE_NAMES[index]
            const style = {
              '--map-sign-left': `${100 * x / MAP_WIDTH}%`,
              '--map-sign-top': `${100 * y / MAP_HEIGHT}%`,
              '--stage-color': STAGE_COLORS[index],
            } as React.CSSProperties
            if (!artist) return <div className="map-sign map-sign-empty" key={venue} data-venue={venue} style={style}>
              <span className="map-sign-venue">{venue}</span>
            </div>
            return (
              <Link
                className="map-sign"
                key={venue}
                data-venue={venue}
                data-stage-reveal={justOpened === artist.id || undefined}
                id={`map-stage-${artist.id}`}
                to={`/stage/${encodeURIComponent(artist.id)}/2026`}
                state={{ colorIndex: index }}
                style={style}
                onClick={event => onEnter(event, artist, index)}
                onFocus={event => {
                  const scroller = frame.current
                  if (!scroller || !canPan) return
                  const button = event.currentTarget.getBoundingClientRect()
                  const view = scroller.getBoundingClientRect()
                  if (button.left < view.left + 8) scroller.scrollLeft += button.left - view.left - 8
                  else if (button.right > view.right - 8) scroller.scrollLeft += button.right - view.right + 8
                }}
                aria-label={`${artist.name}, ${venue}, enter stage`}
              >
                <span className="map-sign-name">{artist.name}</span>
                <span className="map-sign-venue">{venue}</span>
                <span className="stage-entry-action">Enter stage <ArrowRight size={14} weight="bold" aria-hidden="true" /></span>
              </Link>
            )
          })}
        </div>
      </div>
    </>
  )
}
