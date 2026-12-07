import { useId, useState } from "react";
import { ARENA_HEIGHT, ARENA_WIDTH } from "./arena-art";
import type { ArtistPortrait } from "./types";

const headShape = "M414 267Q410 259 424 255L451 254Q459 256 464 263L471 275L468 281L471 294Q466 306 452 315L441 317Q429 313 422 304L415 292L413 278Z";

function BandMusicians() {
  return (
    <g stroke="#292720" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <g data-band-role="guitarist">
        <path d="M383 319L388 344L375 371L370 371M388 344L406 368L411 368
          M385 325L372 344L387 349M386 326L401 336L413 329" fill="none" strokeWidth="4.5" />
        <path d="M390 346L411 320" fill="none" strokeWidth="6" />
        <path d="M390 336C383 333 377 342 380 350C383 358 396 359 400 351C404 343 398 345 396 339Z" fill="#b78dc3" />
        <path d="M390 348L412 322" fill="none" strokeWidth="1.5" />
        <g className="arena-performer-head" style={{ transformOrigin: "383px 320px", animationDelay: "-.32s" }}>
          <path d="M364 298Q369 279 384 280Q403 281 406 298Q401 315 384 320Q368 317 364 298Z"
            fill="#f4d2a4" stroke="#fff5de" strokeWidth="7" />
          <path d="M364 298Q369 279 384 280Q403 281 406 298Q401 315 384 320Q368 317 364 298Z" fill="#f4d2a4" />
          <path d="M365 297Q367 280 384 280Q399 280 405 294L389 290L383 295Z" fill="#7e9a81" />
          <path d="M380 301h.4m13-2h.4m-8 10q4 2 8-2" fill="none" strokeWidth="2.5" />
        </g>
      </g>
      <g data-band-role="drummer">
        <path d="M513 315L513 342M511 320L495 332L504 340M515 321L533 329L540 337
          M501 339L486 328M539 337L555 321" fill="none" strokeWidth="4" />
        <g className="arena-performer-head" style={{ transformOrigin: "513px 315px", animationDelay: "-.66s" }}>
          <path d="M495 291Q502 278 516 280Q531 284 532 299Q528 313 513 317Q497 315 495 291Z"
            fill="#c99071" stroke="#fff5de" strokeWidth="7" />
          <path d="M495 291Q502 278 516 280Q531 284 532 299Q528 313 513 317Q497 315 495 291Z" fill="#c99071" />
          <path d="M495 292Q502 275 519 281Q526 283 531 290L518 293L511 290L504 296Z" fill="#685764" />
          <path d="M506 300h.4m14 0h.4m-13 7q5 3 10 0" fill="none" strokeWidth="2.5" />
        </g>
        <path d="M487 335V367M479 370L487 367L494 370M547 332V366M541 369L547 366L555 369" fill="none" />
        <ellipse cx="487" cy="335" rx="12" ry="3.5" fill="#d8b173" />
        <ellipse cx="547" cy="332" rx="12" ry="3.5" fill="#d8b173" />
        <circle cx="517" cy="356" r="16" fill="#a3b08a" />
        <circle cx="517" cy="356" r="11" fill="#f1e7cb" strokeWidth="2" />
      </g>
    </g>
  );
}

export default function StagePerformer({ portrait, isBand }: { portrait: ArtistPortrait | null; isBand: boolean }) {
  const maskId = useId();
  const [loadedUrl, setLoadedUrl] = useState<string>();
  const image = isBand ? null : portrait;
  const portraitReady = image !== null && image.url === loadedUrl;

  const singer = (
    <>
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
        {image && (
          <image key={image.url} href={image.url} x="406" y="245" width="80" height="80"
            opacity={portraitReady ? 1 : 0} onLoad={() => setLoadedUrl(image.url)}
            onError={() => setLoadedUrl(current => current === image.url ? undefined : current)} />
        )}
      </g>
      <g fill="none" stroke="#23251e" strokeLinecap="round" strokeLinejoin="round">
        <path d="M476 312L469 292" strokeWidth="5" />
        <ellipse cx="468" cy="290" rx="5.4" ry="4.4" transform="rotate(65 468 290)" fill="#e6dfc6" strokeWidth="2" />
        <path d="M465 288L469 286M467 292L471 290" strokeWidth="1" />
      </g>
    </>
  );

  return (
    <svg className="arena-performer" viewBox={`0 0 ${ARENA_WIDTH} ${ARENA_HEIGHT}`}
      data-stage-act={isBand ? "band" : "solo"} aria-hidden="true">
      {isBand ? (
        <>
          <BandMusicians />
          <g transform="translate(108 89) scale(.76)">{singer}</g>
        </>
      ) : singer}
    </svg>
  );
}
