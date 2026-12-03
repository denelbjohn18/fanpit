import { ArrowUpRight, Flag, PushPin, ShareNetwork, X } from "@phosphor-icons/react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ARENA_HEIGHT, ARENA_WIDTH, ARENA_X, ARENA_Y, drawArena, fanRadius } from "./arena-art";
import { compareFans } from "./arena-ranking";
import type { Entry } from "./types";
import "./arena.css";

type ArenaProps = {
  artist: { id: string; name: string; count: number };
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
  color?: string;
  panelOpen?: boolean;
  onPanelOpenChange?: (open: boolean) => void;
  panelHeader?: ReactNode;
};

type PositionedFan = {
  entry: Entry;
  x: number;
  y: number;
};

const locale = typeof navigator === "undefined" ? "en" : navigator.language;
const rankFormat = new Intl.NumberFormat(locale);
const percentFormat = new Intl.NumberFormat(locale, { maximumFractionDigits: 8 });
const MAX_MARKERS = 36;

function initials(name: string) {
  const words = name.trim().split(/\s+/);
  return words.slice(0, 2).map((word) => Array.from(word)[0] ?? "").join("").toLocaleUpperCase() || "?";
}

function fanStatsDescription(fan: Entry) {
  return [
    fan.percentile === null ? null : `top ${percentFormat.format(fan.percentile)}%`,
    fan.rank === null ? null : `global fan #${rankFormat.format(fan.rank)}`,
  ].filter(Boolean).join(", ");
}

function angleFor(id: string) {
  let seed = 2166136261;
  for (const letter of id) seed = Math.imul(seed ^ letter.codePointAt(0)!, 16777619);
  return (seed >>> 0) / 4294967296 * 2 * Math.PI;
}

function positionFans(entries: Entry[], gap: number, reserved: ReadonlySet<string>): PositionedFan[] {
  const position: PositionedFan[] = [];
  for (const entry of entries) {
    if (entry.percentile === null) continue;
    const radius = fanRadius(entry.percentile);
    const startAngle = angleFor(entry.id);
    let best: PositionedFan | undefined;
    let bestDistance = -1;
    for (let slot = 0; slot < 72; slot++) {
      const angle = startAngle + slot * 2.399963;
      const x = ARENA_X + Math.cos(angle) * radius;
      const y = ARENA_Y + Math.sin(angle) * radius;
      const distance = position.reduce((nearest, fan) => Math.min(nearest, (x - fan.x) ** 2 + (y - fan.y) ** 2), Infinity);
      if (distance > bestDistance) {
        best = { entry, x, y };
        bestDistance = distance;
      }
      if (distance >= gap ** 2) break;
    }
    if (best && (bestDistance >= gap ** 2 || reserved.has(entry.id))) position.push(best);
  }
  return position;
}

function twoFanResult(left: Entry, right: Entry) {
  const result = compareFans(left, right);
  if (!result) return "These cards show different rank stats.";
  return result.leader ? `${result.leader.name} leads on ${result.stat}.` : `Tied on ${result.stat}.`;
}

function FanStats({ fan }: { fan: Entry }) {
  return (
    <dl className="arena-fan-stats">
      <div>
        <dt>Top fan</dt>
        <dd>{fan.percentile === null ? "—" : `${percentFormat.format(fan.percentile)}%`}</dd>
      </div>
      <div>
        <dt>Global rank</dt>
        <dd>{fan.rank === null ? "—" : `#${rankFormat.format(fan.rank)}`}</dd>
      </div>
    </dl>
  );
}

export default function Arena({
  artist, entries, highlighted, ownId, spotlightId, revision, pins, onPin, onShare, onEdit, onReport, onMore,
  demo = false, loadingMore = false, color = "#d9ed6e", panelOpen, onPanelOpenChange, panelHeader,
}: ArenaProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const art = useRef<HTMLDivElement>(null);
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const rosterHeading = useRef<HTMLHeadingElement>(null);
  const detailTrigger = useRef<HTMLButtonElement>(null);
  const [artWidth, setArtWidth] = useState(ARENA_WIDTH);
  const [selectedId, setSelectedId] = useState<string | null | undefined>();
  const [hoveredId, setHoveredId] = useState<string>();
  const allEntries = new Map([...highlighted, ...entries].map((entry) => [entry.id, entry]));
  const getFan = (id: string | null | undefined) => id ? allEntries.get(id) : undefined;
  const active = selectedId === undefined ? getFan(spotlightId) ?? getFan(pins[0]) ?? getFan(ownId) : getFan(selectedId);
  const pinned = pins.flatMap((id) => {
    const entry = getFan(id);
    return entry ? [entry] : [];
  });
  const priority = [ownId, ...pins].flatMap((id) => {
    const entry = getFan(id);
    return entry ? [entry] : [];
  });
  const visibleFans = [...new Map([...priority, ...entries].map((entry) => [entry.id, entry])).values()];
  // Marker buttons are 44 CSS pixels regardless of the art's responsive scale.
  const markerGap = 44 * ARENA_WIDTH / artWidth;
  const positioned = positionFans(
    visibleFans.filter((entry) => entry.percentile !== null).slice(0, MAX_MARKERS),
    markerGap,
    new Set(priority.map((entry) => entry.id)),
  );
  const hoverPosition = positioned.find((fan) => fan.entry.id === hoveredId);

  useLayoutEffect(() => {
    if (spotlightId) setSelectedId(spotlightId);
  }, [spotlightId, revision]);

  useEffect(() => {
    if (canvas.current) drawArena(canvas.current, color);
  }, [color]);

  useLayoutEffect(() => {
    const node = art.current;
    if (!node) return;
    const update = (width: number) => { if (width > 0) setArtWidth(width); };
    update(node.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => update(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  function select(id: string, trigger: HTMLButtonElement) {
    detailTrigger.current = trigger;
    setHoveredId(undefined);
    setSelectedId(id);
    onPanelOpenChange?.(true);
    window.requestAnimationFrame(() => detailHeading.current?.focus());
  }

  function closeDetail() {
    setSelectedId(null);
    window.requestAnimationFrame(() => {
      const trigger = detailTrigger.current;
      if (trigger?.isConnected) trigger.focus();
      else rosterHeading.current?.focus();
    });
  }

  return (
    <section className="arena-page" style={{ "--arena-color": color } as CSSProperties}>
      <div className="arena-scene">
        <div className="arena-art" ref={art}>
          <canvas ref={canvas} width={ARENA_WIDTH * 2} height={ARENA_HEIGHT * 2} aria-hidden="true" />
          <div className="arena-markers" role="group" aria-label="Fan positions">
            {positioned.map(({ entry, x, y }) => {
              const isOwn = ownId === entry.id;
              const isPinned = pins.includes(entry.id);
              const label = `${entry.name}, ${fanStatsDescription(entry)}${isOwn ? ", your spot" : ""}`;
              return (
                <button
                  key={entry.id}
                  type="button"
                  className={`arena-marker${isOwn ? " is-you" : ""}${isPinned ? " is-pinned" : ""}`}
                  aria-label={label}
                  aria-pressed={active?.id === entry.id}
                  style={{ left: `${x / ARENA_WIDTH * 100}%`, top: `${y / ARENA_HEIGHT * 100}%` }}
                  onMouseEnter={() => setHoveredId(entry.id)}
                  onMouseLeave={() => setHoveredId(undefined)}
                  onFocus={() => setHoveredId(entry.id)}
                  onBlur={() => setHoveredId(undefined)}
                  onClick={(event) => select(entry.id, event.currentTarget)}
                >
                  <span className="arena-marker-initials">{initials(entry.name)}</span>
                  {isOwn && <small aria-hidden="true">You</small>}
                </button>
              );
            })}
            {hoverPosition && (
              <div
                className="arena-spot-tip"
                aria-hidden="true"
                style={{
                  left: `${hoverPosition.x / ARENA_WIDTH * 100}%`,
                  top: `${hoverPosition.y / ARENA_HEIGHT * 100}%`,
                }}
              >
                <b>{hoverPosition.entry.name}</b>
                <span>Top {percentFormat.format(hoverPosition.entry.percentile!)}%</span>
              </div>
            )}
          </div>
        </div>
      </div>

      <aside id="stage-panel" className="festival-panel arena-panel" data-open={Boolean(panelOpen)} inert={!panelOpen} aria-label="Artist stage">
        {panelHeader}
        <div className="panel-body">
          <header className="arena-title">
            <p className="arena-kicker"><span />{demo ? "Sample crowd" : "Artist stage"}</p>
            <h1 tabIndex={-1} data-route-heading>{artist.name}</h1>
            <p className="arena-count">{rankFormat.format(artist.count)} {artist.count === 1 ? "fan" : "fans"} in the crowd</p>
            {!demo && (
              <div className="arena-actions">
                <button className="arena-action" type="button" onClick={() => onShare("spot")}>
                  <ShareNetwork size={17} aria-hidden="true" />
                  {ownId ? "Share my spot" : "Share stage"}
                </button>
                {onEdit && <button className="arena-action" type="button" onClick={onEdit}>Edit your card</button>}
              </div>
            )}
          </header>

          {active && (
            <section className="arena-details" aria-labelledby="fan-card-heading">
              <div className="arena-person">
                <span className="arena-initial-badge" aria-hidden="true">{initials(active.name)}</span>
                <div>
                  <h2 id="fan-card-heading" tabIndex={-1} ref={detailHeading}>{active.name}</h2>
                  <p>{active.id === ownId ? "Your card" : demo ? "Sample card" : "Fan-submitted card"}</p>
                </div>
                <button className="arena-icon-button" type="button" aria-label="Close fan details" onClick={closeDetail}>
                  <X size={17} aria-hidden="true" />
                </button>
              </div>
              <FanStats fan={active} />
              <div className="arena-actions">
                <button
                  className="arena-action"
                  type="button"
                  aria-pressed={pins.includes(active.id)}
                  disabled={pins.length >= 5 && !pins.includes(active.id)}
                  onClick={() => onPin(active.id)}
                >
                  <PushPin size={16} aria-hidden="true" />
                  {pins.includes(active.id) ? "Unpin" : "Pin to compare"}
                </button>
                {!demo && active.id !== ownId && (
                  <button className="arena-quiet" type="button" onClick={() => onReport(active.id)}>
                    <Flag size={15} aria-hidden="true" /> Report
                  </button>
                )}
              </div>
            </section>
          )}

          {pinned.length > 0 && (
            <section className="arena-compare" aria-labelledby="compare-heading">
              <div className="arena-section-head">
                <h2 id="compare-heading">Compare fans</h2>
                {!demo && (
                  <button className="arena-quiet" type="button" onClick={() => onShare("comparison")}>
                    <ShareNetwork size={17} aria-hidden="true" /> Share
                  </button>
                )}
              </div>
              <ul className="arena-fan-list">
                {pinned.map((fan) => (
                  <li key={fan.id}>
                    <button className="arena-fan-row" type="button" onClick={(event) => select(fan.id, event.currentTarget)}>
                      <span className="arena-initial-badge" aria-hidden="true">{initials(fan.name)}</span>
                      <span><b>{fan.name}</b><small>{fanStatsDescription(fan)}</small></span>
                    </button>
                    <button className="arena-icon-button" type="button" aria-label={`Remove ${fan.name} from comparison`} onClick={() => onPin(fan.id)}>
                      <X size={17} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
              {pinned.length === 2 && <p className="arena-compare-result">{twoFanResult(pinned[0], pinned[1])}</p>}
            </section>
          )}

          <section className="arena-roster" aria-labelledby="arena-roster-heading">
            <h2 id="arena-roster-heading" tabIndex={-1} ref={rosterHeading}>Fan cards</h2>
            {visibleFans.length ? (
              <>
                {positioned.length > 0 && <p className="arena-legend">Closer to the stage means a higher top-fan tier.</p>}
                <ul className="arena-fan-list">
                  {visibleFans.map((fan) => {
                    const isPinned = pins.includes(fan.id);
                    return (
                      <li key={fan.id}>
                        <button className="arena-fan-row" onClick={(event) => select(fan.id, event.currentTarget)} type="button">
                          <span className="arena-initial-badge" aria-hidden="true">{initials(fan.name)}</span>
                          <span>
                            <b>{fan.name}{fan.id === ownId ? " (you)" : ""}</b>
                            <small>{fanStatsDescription(fan)}</small>
                          </span>
                          <ArrowUpRight size={15} aria-hidden="true" />
                        </button>
                        <button
                          className="arena-icon-button"
                          aria-pressed={isPinned}
                          aria-label={isPinned ? `Unpin ${fan.name}` : `Pin ${fan.name}`}
                          type="button"
                          disabled={pins.length >= 5 && !isPinned}
                          onClick={() => onPin(fan.id)}
                        ><PushPin size={17} weight={isPinned ? "fill" : "regular"} aria-hidden="true" /></button>
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : <p className="arena-legend">Be the first fan in this crowd.</p>}
            {onMore && (
              <button className="arena-action arena-more" type="button" onClick={onMore} disabled={loadingMore}>
                {loadingMore ? "Loading…" : "Load more fans"}
              </button>
            )}
          </section>
        </div>
      </aside>
    </section>
  );
}
