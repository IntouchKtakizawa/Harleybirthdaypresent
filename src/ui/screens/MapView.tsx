// Full map overview: roads, places, activities and the completion breakdown.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Game } from '../../game/Game';
import { audio } from '../../game/audio/AudioManager';
import { Bar, type G } from '../components';
import { Icon, ICON_PATHS, KIND_COLOR, KIND_LABEL } from '../icons';
import { useBack } from '../nav';
import { fmtTime } from '../util';

export type MapData = NonNullable<ReturnType<Game['mapData']>>;

/** Heading → SVG/canvas rotation (degrees) for an arrow drawn pointing +x.
 *  Forward is (sin h, cos h) in world (x, z); map space keeps x → right, z → down. */
export const headingDeg = (h: number) => (Math.atan2(Math.cos(h), Math.sin(h)) * 180) / Math.PI;

const MEDAL: Record<string, string> = { gold: '#e8b04a', silver: '#b9bcc0', bronze: '#c27a45' };

export function pathString(p: [number, number][]) {
  if (!p.length) return '';
  let s = `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
  for (let i = 1; i < p.length; i++) s += `L${p[i][0].toFixed(1)} ${p[i][1].toFixed(1)}`;
  const a = p[0];
  const b = p[p.length - 1];
  if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 60) s += 'Z';
  return s;
}

export function MapView({ game }: G) {
  const [d, setD] = useState<MapData | null>(() => game.mapData());
  const refresh = useCallback(() => setD(game.mapData()), [game]);
  useEffect(() => {
    const id = setInterval(refresh, 500);
    return () => clearInterval(id);
  }, [refresh]);
  const close = () => game.closeOverlay();
  useBack(close);
  const roads = useMemo(() => (d ? d.paths.map(pathString) : []), [d?.paths]);

  if (!d) {
    return (
      <div className="modal-wrap ia" data-nav-root>
        <div className="modal panel pop">
          <h2>No map loaded</h2>
          <button type="button" className="btn" data-autofocus onClick={close}>
            Close
          </button>
        </div>
      </div>
    );
  }

  const track = (id: string | null) => {
    audio.click();
    game.trackActivity(id);
    refresh();
  };
  const b = d.breakdown;
  const shownLocs = d.locations.filter((l) => l.found || !l.hidden);
  const rows: [string, number, [number, number], string][] = [
    ['Locations', 40, b.locations, 'accent'],
    ['Roads', 25, b.roads, 'accent'],
    ['Activities', 20, b.activities, 'accent'],
    ['Secrets', 15, b.secrets, 'accent'],
  ];
  const [px, py] = d.player;

  return (
    <div className="screen mapview ia" data-nav-root>
      <div className="mv-map">
        <svg viewBox={`0 0 ${d.size} ${d.size}`} className="mv-svg" role="img" aria-label={`Map of ${d.mapName}`}>
          <defs>
            {Object.entries(ICON_PATHS).map(([k, p]) => (
              <path key={k} id={`ico-${k}`} d={p} />
            ))}
          </defs>
          <rect x="0" y="0" width={d.size} height={d.size} rx="28" className="mv-bg" />
          {roads.map((r, i) => (
            <path key={`o${i}`} d={r} className="mv-road-edge" />
          ))}
          {roads.map((r, i) => (
            <path key={`r${i}`} d={r} className="mv-road" />
          ))}
          {shownLocs.map((l) => (
            <g key={l.id} transform={`translate(${l.pos[0]} ${l.pos[1]})`} className={`mv-loc ${l.found ? 'found' : 'unknown'}`}>
              <title>{l.found ? `${l.name} · ${KIND_LABEL[l.kind] ?? l.kind}` : 'Undiscovered place'}</title>
              <circle r="17" fill={l.found ? KIND_COLOR[l.kind] ?? '#777' : '#6d655c'} />
              {l.found ? (
                <use href={`#ico-${l.kind}`} transform="translate(-11 -11) scale(0.92)" className="mv-ico" />
              ) : (
                <text y="7" textAnchor="middle" className="mv-q">
                  ?
                </text>
              )}
            </g>
          ))}
          {d.activities.map((a) =>
            a.pos ? (
              <g key={a.id} transform={`translate(${a.pos[0]} ${a.pos[1]})`} className={`mv-act ${a.done ? 'done' : ''} ${a.tracked ? 'tracked' : ''}`} onClick={() => track(a.tracked ? null : a.id)}>
                <title>{`${a.name} · ${KIND_LABEL[a.kind] ?? a.kind}${a.done ? ' · done' : ''}`}</title>
                {a.tracked && <circle r="30" className="mv-track-ring" />}
                <rect x="-16" y="-16" width="32" height="32" rx="8" transform="rotate(45)" fill={KIND_COLOR[a.kind] ?? '#e2553e'} />
                <use href={`#ico-${a.kind}`} transform="translate(-10 -10) scale(0.84)" className="mv-ico" />
                {a.done && <circle cx="15" cy="-15" r="8" className="mv-done-dot" />}
              </g>
            ) : null,
          )}
          {d.target && (
            <g transform={`translate(${d.target[0]} ${d.target[1]})`}>
              <circle r="22" className="mv-target" />
              <circle r="7" className="mv-target-dot" />
            </g>
          )}
          {d.bike && (
            <g transform={`translate(${d.bike[0]} ${d.bike[1]})`}>
              <circle r="17" className="mv-bike-bg" />
              <use href="#ico-bike" transform="translate(-11 -11) scale(0.92)" className="mv-ico dark" />
            </g>
          )}
          <g transform={`translate(${px} ${py}) rotate(${headingDeg(d.heading)})`}>
            <circle r="26" className="mv-player-halo" />
            <path d="M20 0 L-12 13 L-5 0 L-12 -13 Z" className="mv-player" />
          </g>
        </svg>
        <div className="mv-legend">
          <span>
            <i className="lg-dot you" /> You
          </span>
          <span>
            <i className="lg-dot q">?</i> Undiscovered
          </span>
          <span>
            <i className="lg-dia" /> Activity (click to track)
          </span>
          {d.bike && (
            <span>
              <Icon name="bike" size={14} /> Your bike
            </span>
          )}
        </div>
      </div>

      <aside className="mv-side panel">
        <div className="mv-head">
          <div>
            <div className="eyebrow">{d.mapName}</div>
            <div className="mv-explored">
              <small>Map explored</small>
              <b>{b.percent}%</b>
            </div>
          </div>
          <button type="button" className="btn" onClick={close}>
            Close <span className="muted">Tab</span>
          </button>
        </div>
        <div className="mv-break">
          {rows.map(([label, w, [done, total]]) => (
            <div className="mv-brow" key={label}>
              <span className="mv-bl">
                {label} <small>{w}%</small>
              </span>
              <Bar value={total > 0 ? done / total : 0} />
              <span className="mv-bn">
                {done}/{total || '?'}
              </span>
            </div>
          ))}
          <div className="mv-charms">
            <Icon name="secret" size={16} /> Road charms found <b>{d.secrets.found}</b> / {d.secrets.total}
          </div>
        </div>

        <div className="mv-lists">
          <section>
            <h3>Activities</h3>
            {d.activities.length === 0 && <p className="muted">No activities on this map.</p>}
            <ul className="mv-acts">
              {d.activities.map((a, i) => (
                <li key={a.id} className={`${a.done ? 'done' : ''} ${a.tracked ? 'tracked' : ''}`}>
                  <span className="mva-ico" style={{ background: KIND_COLOR[a.kind] ?? '#e2553e' }}>
                    <Icon name={a.kind} size={16} />
                  </span>
                  <span className="mva-body">
                    <b>
                      {a.done && <span className="ok-tick">✓ </span>}
                      {a.name}
                    </b>
                    <small>
                      {KIND_LABEL[a.kind] ?? a.kind}
                      {a.medal && (
                        <>
                          {' · '}
                          <span className="medal" style={{ color: MEDAL[a.medal] }}>
                            ● {a.medal}
                          </span>
                        </>
                      )}
                      {a.best != null && ` · best ${fmtTime(a.best)}`}
                    </small>
                    <small className="mva-desc">{a.desc}</small>
                  </span>
                  <button type="button" className={`btn small ${a.tracked ? 'accent' : ''}`} data-autofocus={i === 0 ? '' : undefined} onClick={() => track(a.tracked ? null : a.id)}>
                    {a.tracked ? 'Tracking' : 'Track'}
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h3>
              Places <span className="muted">
                {b.locations[0]}/{b.locations[1] || '?'}
              </span>
            </h3>
            <ul className="mv-places">
              {shownLocs.map((l) => (
                <li key={l.id} className={l.found ? 'found' : ''}>
                  <span className="mvp-ico" style={{ background: l.found ? KIND_COLOR[l.kind] ?? '#777' : undefined }}>
                    {l.found ? <Icon name={l.kind} size={14} /> : '?'}
                  </span>
                  <span>
                    <b>{l.found ? l.name : '???'}</b>
                    {l.found && <small>{l.nameJa ? `${l.nameJa} · ` : ''}{KIND_LABEL[l.kind] ?? l.kind}</small>}
                  </span>
                </li>
              ))}
              {d.locations.length > shownLocs.length && <li className="muted hidden-note">+ {d.locations.length - shownLocs.length} hidden places reachable only on foot</li>}
            </ul>
          </section>
        </div>
      </aside>
    </div>
  );
}
