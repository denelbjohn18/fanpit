import { useId, useState } from "react";
import { ARENA_HEIGHT, ARENA_WIDTH } from "./arena-art";
import type { ArtistPortrait } from "./stage-media-picks";

const headShape = "M414 267Q410 259 424 255L451 254Q459 256 464 263L471 275L468 281L471 294Q466 306 452 315L441 317Q429 313 422 304L415 292L413 278Z";

export default function StagePerformer({ portrait }: { portrait: ArtistPortrait | null }) {
  const maskId = useId();
  const [brokenUrl, setBrokenUrl] = useState<string>();
  const photo = portrait && portrait.url !== brokenUrl ? portrait : null;
  let paperShape = headShape;
  let transform: string | undefined;
  let strokeScale = 1;
  let imageBox = { x: 409, y: 253, width: 65, height: 65 };

  if (photo?.crop && photo.outline) {
    const { x, y, width, height } = photo.crop;
    const scale = Math.min(65 / (width * photo.width), 66 / (height * photo.height));
    const left = 442 - (x + width / 2) * photo.width * scale;
    const top = 286 - (y + height / 2) * photo.height * scale;
    paperShape = photo.outline;
    transform = `translate(${left} ${top}) scale(${scale})`;
    strokeScale = 1 / scale;
    imageBox = { x: 0, y: 0, width: photo.width, height: photo.height };
  }

  return (
    <svg className="arena-performer" viewBox={`0 0 ${ARENA_WIDTH} ${ARENA_HEIGHT}`} aria-hidden="true">
      <defs><clipPath id={maskId}><path d={paperShape} /></clipPath></defs>
      <g fill="none" stroke="#23251e" strokeLinecap="round" strokeLinejoin="round">
        <path d="M475 306C507 319 479 335 487 347S520 367 509 381Q502 388 517 389" strokeWidth="1.8" />
        <path d="M446 313L447 321L445 346L423 368L417 370M445 346L465 370L473 369
          M447 321L429 331L432 342M447 321L466 329L475 310" strokeWidth="5.2" />
        <path d="M476 312L474 298" strokeWidth="5" />
        <ellipse cx="473" cy="296" rx="5.4" ry="4.4" transform="rotate(60 473 296)" fill="#e6dfc6" strokeWidth="2" />
        <path d="M470 294L474 292M472 298L476 296" strokeWidth="1" />
      </g>
      <g className="arena-performer-head">
        <g transform={transform}>
          <path d={paperShape} fill="#f5ecd3" stroke="#292720" strokeWidth={8 * strokeScale} strokeLinejoin="round" />
          {photo ? (
            <image href={photo.url} {...imageBox} clipPath={`url(#${maskId})`}
              preserveAspectRatio="xMidYMin slice" onError={() => setBrokenUrl(photo.url)} />
          ) : (
            <g clipPath={`url(#${maskId})`} stroke="#252720" strokeWidth="2.5" strokeLinejoin="round">
              <path d={headShape} fill="#bf9ecd" />
              <path d="M419 277Q419 265 434 264Q451 260 460 268L465 278Q451 273 435 282L418 286Z" fill="#668274" />
              <path d="M423 282L434 280L456 274Q462 273 466 279L457 286L427 290Z" fill="#88a68a" />
              <path d="M434 293l.1 .6m15-2l.1 .6" strokeLinecap="round" strokeWidth="3" />
              <path d="M439 302Q445 298 451 301Q449 309 443 308Z" fill="#fcf0cd" />
            </g>
          )}
          <path d={paperShape} fill="none" stroke="#fff5de" strokeWidth={4.8 * strokeScale} strokeLinejoin="round" />
        </g>
      </g>
    </svg>
  );
}
