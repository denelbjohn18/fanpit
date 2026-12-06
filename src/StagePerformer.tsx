import { useId, useState } from "react";
import { ARENA_HEIGHT, ARENA_WIDTH } from "./arena-art";
import type { ArtistPortrait } from "./types";

const headShape = "M414 267Q410 259 424 255L451 254Q459 256 464 263L471 275L468 281L471 294Q466 306 452 315L441 317Q429 313 422 304L415 292L413 278Z";

export default function StagePerformer({ portrait }: { portrait: ArtistPortrait | null }) {
  const maskId = useId();
  const [loadedUrl, setLoadedUrl] = useState<string>();
  const portraitReady = portrait !== null && portrait.url === loadedUrl;

  return (
    <svg className="arena-performer" viewBox={`0 0 ${ARENA_WIDTH} ${ARENA_HEIGHT}`} aria-hidden="true">
      <g fill="none" stroke="#23251e" strokeLinecap="round" strokeLinejoin="round">
        <path d="M475 306C507 319 479 335 487 347S520 367 509 381Q502 388 517 389" strokeWidth="1.8" />
        <path d="M446 313L447 321L445 346L423 368L417 370M445 346L465 370L473 369
          M447 321L429 331L432 342M447 321L466 329L475 310" strokeWidth="5.2" />
      </g>
      <g className="arena-performer-head">
        {!portraitReady && (
          <g>
            <defs><clipPath id={maskId}><path d={headShape} /></clipPath></defs>
            <path d={headShape} fill="#f5ecd3" stroke="#292720" strokeWidth="8" strokeLinejoin="round" />
            <g clipPath={`url(#${maskId})`} stroke="#252720" strokeWidth="2.5" strokeLinejoin="round">
              <path d={headShape} fill="#bf9ecd" />
              <path d="M419 277Q419 265 434 264Q451 260 460 268L465 278Q451 273 435 282L418 286Z" fill="#668274" />
              <path d="M423 282L434 280L456 274Q462 273 466 279L457 286L427 290Z" fill="#88a68a" />
              <path d="M434 293l.1 .6m15-2l.1 .6" strokeLinecap="round" strokeWidth="3" />
              <path d="M439 302Q445 298 451 301Q449 309 443 308Z" fill="#fcf0cd" />
            </g>
            <path d={headShape} fill="none" stroke="#fff5de" strokeWidth="4.8" strokeLinejoin="round" />
          </g>
        )}
        {portrait && (
          <image key={portrait.url} href={portrait.url} x="406" y="245" width="80" height="80"
            opacity={portraitReady ? 1 : 0} onLoad={() => setLoadedUrl(portrait.url)}
            onError={() => setLoadedUrl(current => current === portrait.url ? undefined : current)} />
        )}
      </g>
      <g fill="none" stroke="#23251e" strokeLinecap="round" strokeLinejoin="round">
        <path d="M476 312L469 292" strokeWidth="5" />
        <ellipse cx="468" cy="290" rx="5.4" ry="4.4" transform="rotate(65 468 290)" fill="#e6dfc6" strokeWidth="2" />
        <path d="M465 288L469 286M467 292L471 290" strokeWidth="1" />
      </g>
    </svg>
  );
}
