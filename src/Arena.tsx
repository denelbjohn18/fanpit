import { CaretDown, Flag, Info, PushPin, ShareNetwork } from "@phosphor-icons/react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { ARENA_HEIGHT, ARENA_WIDTH, drawArena } from "./arena-art";
import { markerSize, ownMarkerLift, ownMarkerSize, positionFans, type ArtView } from "./arena-markers";
import { compareFans, rankCrowdFans } from "./arena-ranking";
import { FanAvatar } from "./fan-avatar";
import StagePerformer from "./StagePerformer";
import type { ArtistPortrait, Entry } from "./types";
import "./arena.css";

type ArenaProps = {
  artist: { id: string; name: string };
  portrait: ArtistPortrait | null;
  isBand: boolean;
  entries: Entry[];
  highlighted: Entry[];
  ownId?: string;
  spotlightId?: string;
  revision: number;
  pins: string[];
  onPin: (id: string) => void;
  onShare: (which?: "spot" | "comparison") => void;
  onEdit?: () => void;
  onReport: (id: string) => void;
  onMore?: () => void;
  demo?: boolean;
  loadingMore?: boolean;
  color: string;
  panelOpen: boolean;
  onPanelOpenChange: (open: boolean) => void;
};

const locale = typeof navigator === "undefined" ? "en" : navigator.language;
const rankFormat = new Intl.NumberFormat(locale);
const percentFormat = new Intl.NumberFormat(locale, { maximumFractionDigits: 8 });
const ownLabelWidth = 176;

function fanStats(fan: Entry) {
  return [
    fan.percentile === null ? null : `Top ${percentFormat.format(fan.percentile)}%`,
    fan.rank === null ? null : `#${rankFormat.format(fan.rank)}`,
  ].filter(Boolean).join(" · ");
}

function ownSpotLabel(fan: Entry) {
  if (fan.percentile !== null) return `You · Top ${percentFormat.format(fan.percentile)}%`;
  if (fan.rank !== null) return `You · Global #${rankFormat.format(fan.rank)}`;
  return "You";
}

function ownLabelOffset(x: number, view: ArtView) {
  const screenX = (x / ARENA_WIDTH - 0.5) * view.artWidth + view.width / 2;
  const edge = ownLabelWidth / 2 + 4;
  return Math.max(edge, Math.min(screenX, view.width - edge)) - screenX;
}

function SpotGuide({ own, showRings, onToggle }: { own?: Entry; showRings: boolean; onToggle: () => void }) {
  const guideKey = own ? "fanpit:your-spot-guide-seen" : "fanpit:crowd-spot-guide-seen";
  const [firstVisit, setFirstVisit] = useState(() => {
    try { return localStorage.getItem(guideKey) !== "true"; } catch { return true; }
  });

  useEffect(() => {
    try { localStorage.setItem(guideKey, "true"); } catch { /* The guide also works without storage. */ }
  }, [guideKey]);

  return (
    <section className="arena-spot-guide" aria-label={own ? "Your spot" : "Stage positions"}>
      <div className="arena-spot-guide-header">
        {own && <h2>Your spot</h2>}
        <button type="button" aria-pressed={showRings} aria-controls="arena-spot-info" onClick={() => {
          setFirstVisit(false);
          onToggle();
        }}>
          <Info size={17} aria-hidden="true" /> How spots work
        </button>
      </div>
      <div id="arena-spot-info" className="arena-spot-info" hidden={!firstVisit && !showRings}>
        <p>A smaller Top Fan % puts you closer to the stage.</p>
        {own?.percentile === null && <p>Your card shows a global rank. You need a Top Fan % for a spot based on your stats.</p>}
        {showRings && <p>The rings show approximate distance.</p>}
      </div>
    </section>
  );
}

export default function Arena({
  artist, portrait, isBand, entries, highlighted, ownId, spotlightId, revision, pins, onPin, onShare, onEdit, onReport, onMore,
  demo = false, loadingMore = false, color, panelOpen, onPanelOpenChange,
}: ArenaProps) {
  const scene = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const art = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<ArtView>();
  const [selectedId, setSelectedId] = useState<string | null>(spotlightId ?? pins[0] ?? null);
  const [showSpotRings, setShowSpotRings] = useState(false);

  const fans = new Map([...highlighted, ...entries].map(entry => [entry.id, entry]));
  const own = ownId ? fans.get(ownId) : undefined;
  const ranked = [...fans.values()].sort(rankCrowdFans);
  const pinned = pins.flatMap(id => {
    const entry = fans.get(id);
    return entry ? [entry] : [];
  });
  const markerIds = [...new Set([ownId, spotlightId, ...pins, ...ranked.slice(0, 2).map(fan => fan.id)])];
  const markers = markerIds.flatMap(id => {
    const entry = id ? fans.get(id) : undefined;
    return entry ? [entry] : [];
  });
  const positioned = view ? positionFans(markers, ownId, view) : [];
  const ownPosition = positioned.find(({ entry }) => entry.id === ownId);
  const comparison = pinned.length === 2 ? compareFans(pinned[0], pinned[1]) : null;

  useLayoutEffect(() => {
    if (spotlightId) setSelectedId(spotlightId);
  }, [spotlightId, revision]);

  useLayoutEffect(() => {
    const field = scene.current;
    const drawing = canvas.current;
    const overlay = art.current;
    if (!field || !drawing || !overlay) return;

    let previous: ArtView | undefined;
    function paint() {
      if (!field || !drawing || !overlay) return;
      const next = { width: field.clientWidth, height: field.clientHeight, artWidth: overlay.offsetWidth };
      if (!next.width || !next.height || !next.artWidth) return;
      if (previous?.width === next.width && previous.height === next.height && previous.artWidth === next.artWidth) return;
      previous = next;
      const density = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(3_000_000 / (next.width * next.height)));
      drawing.width = Math.round(next.width * density);
      drawing.height = Math.round(next.height * density);
      drawArena(drawing, color, next, showSpotRings);
      setView(next);
    }

    paint();
    const observer = new ResizeObserver(paint);
    observer.observe(field);
    return () => observer.disconnect();
  }, [color, showSpotRings]);

  function selectMarker(id: string) {
    setSelectedId(id);
    onPanelOpenChange(true);
    window.requestAnimationFrame(() => document.getElementById(`arena-fan-${id}`)?.focus());
  }

  return (
    <section className="arena-page" style={{
      "--arena-color": color,
      "--arena-marker-size": `${markerSize}px`,
      "--arena-own-marker-size": `${ownMarkerSize}px`,
      "--arena-own-marker-lift": `${ownMarkerLift}px`,
      "--arena-own-label-width": `${ownLabelWidth}px`,
    } as CSSProperties}
      aria-label={`${artist.name} stage`}>
      <div className="arena-scene" ref={scene}>
        <canvas className="arena-field" ref={canvas} aria-hidden="true" />
        <div className="arena-art" ref={art}>
          <StagePerformer portrait={portrait} isBand={isBand} />
          <div className="arena-markers" role="group" aria-label="Fan positions">
            {positioned.map(({ entry, x, y }) => {
              const isOwn = ownId === entry.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  className={`arena-marker${isOwn ? " is-you" : ""}`}
                  aria-label={`${entry.name}${isOwn ? " (you)" : ""}, ${fanStats(entry)}`}
                  aria-controls="stage-panel"
                  style={{
                    left: `${x / ARENA_WIDTH * 100}%`,
                    top: `${y / ARENA_HEIGHT * 100}%`,
                    "--arena-own-label-offset": isOwn && view ? `${ownLabelOffset(x, view)}px` : undefined,
                  } as CSSProperties}
                  onClick={() => selectMarker(entry.id)}
                >
                  <FanAvatar fan={entry} />
                  <small aria-hidden="true">{isOwn ? ownSpotLabel(entry) : entry.name}</small>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="arena-chrome" data-own-spot-above={Boolean(ownPosition && ownPosition.y < ARENA_HEIGHT / 2)}>
        <SpotGuide key={own ? "personal" : "guest"} own={own} showRings={showSpotRings}
          onToggle={() => setShowSpotRings(visible => !visible)} />

        <aside className="arena-leaderboard" data-open={panelOpen} aria-label="Fan rankings">
          <h2>
            <button id="panel-toggle" className="arena-panel-toggle" type="button" aria-controls="stage-panel"
              aria-expanded={panelOpen} onClick={() => onPanelOpenChange(!panelOpen)}>
              check your croud
              <CaretDown size={16} weight="bold" aria-hidden="true" />
            </button>
          </h2>
          <div id="stage-panel" className="arena-leaderboard-body" hidden={!panelOpen}>
            {portrait && (
              <p className="arena-photo-credit">
                Photo by {portrait.author} · <a className="artist-name" href={portrait.sourceUrl} target="_blank" rel="noreferrer">{portrait.title}</a>
                {" · "}<a href={portrait.licenseUrl} target="_blank" rel="noreferrer">{portrait.license}</a> · cropped
              </p>
            )}
            {pinned.length > 0 && (
              <section className="arena-pinned" aria-label="Pinned fans">
                <h3>Pinned fans</h3>
                <ul>
                  {pinned.map(fan => <li key={fan.id}><b>{fan.name}</b><span>{fanStats(fan)}</span></li>)}
                </ul>
                {pinned.length === 2 && (
                  <p className="arena-list-note">
                    {comparison
                      ? comparison.leader ? `${comparison.leader.name} leads on ${comparison.stat}.` : `Tied on ${comparison.stat}.`
                      : "These cards show different rank stats."}
                  </p>
                )}
                {!demo && <button className="arena-action" type="button" onClick={() => onShare("comparison")}>Share comparison</button>}
              </section>
            )}
            {ranked.length ? (
              <ol className="arena-fan-list" role="list">
                {ranked.map(fan => {
                  const isOwn = fan.id === ownId;
                  const isPinned = pins.includes(fan.id);
                  const expanded = selectedId === fan.id;
                  return (
                    <li key={fan.id} className={isOwn ? "is-you" : undefined}>
                      <button type="button" id={`arena-fan-${fan.id}`} className="arena-fan-row" aria-expanded={expanded}
                        onClick={() => setSelectedId(expanded ? null : fan.id)}>
                        <FanAvatar fan={fan} />
                        <span>
                          <b>{fan.name}{isOwn ? " (you)" : ""}</b>
                          <small>{fanStats(fan)}</small>
                        </span>
                        {isPinned && <PushPin size={14} weight="fill" aria-label="Pinned" />}
                      </button>
                      {expanded && (
                        <div className="arena-fan-actions">
                          <button type="button" className="arena-action" aria-pressed={isPinned}
                            disabled={pins.length >= 5 && !isPinned} onClick={() => onPin(fan.id)}>
                            {isPinned ? "Unpin" : "Pin to compare"}
                          </button>
                          {!demo && isOwn && onEdit && <button className="arena-action" type="button" onClick={onEdit}>Edit card</button>}
                          {!demo && !isOwn && (
                            <button className="arena-action" type="button" onClick={() => onReport(fan.id)}>
                              <Flag size={14} aria-hidden="true" /> Report
                            </button>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            ) : <p className="arena-list-note">Be the first fan in this crowd.</p>}
            {onMore && (
              <button className="arena-action arena-more" type="button" onClick={onMore} disabled={loadingMore}>
                {loadingMore ? "Loading…" : "Load more fans"}
              </button>
            )}
            {!demo && (
              <footer className="arena-leaderboard-footer">
                <button className="arena-action" type="button" onClick={() => onShare("spot")}>
                  <ShareNetwork size={15} aria-hidden="true" /> {ownId ? "Share my spot" : "Share stage"}
                </button>
              </footer>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}
