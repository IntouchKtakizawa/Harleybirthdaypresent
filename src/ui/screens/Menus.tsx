// Boot, main menu, loading, controls and credits.
import { useEffect, useState } from 'react';
import { store, useStore, type Screen } from '../store';
import { audio } from '../../game/audio/AudioManager';
import { input } from '../../game/input';
import { save } from '../../game/save';
import { overallPercent, totalPoints, isUnlocked } from '../../game/systems/Progress';
import { MAPS, MAP_BY_ID } from '../../game/world/maps';
import { BIKE_BY_ID } from '../../game/bikes/catalog';
import { CashChip, KeyCap, MusicPlayer, ScreenHeader, type G } from '../components';
import { useBack, useAutoFocus } from '../nav';
import { useRev } from '../util';

// ── Boot ─────────────────────────────────────────────────────────────────────
export function Boot({ game }: G) {
  useEffect(() => {
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      audio.resume();
      store.set({ started: true });
      game.enterMenu();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      go();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', go);
    const offA = input.on('navOk', go);
    const offStart = input.on('pause', go);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', go);
      offA();
      offStart();
    };
  }, [game]);
  return (
    <div className="screen boot ia" role="button" aria-label="Press any key or click to start">
      <div className="boot-sun" />
      <div className="boot-hills" />
      <div className="boot-inner">
        <div className="boot-mark">
          <svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
            <circle cx="32" cy="32" r="29" fill="none" stroke="currentColor" strokeWidth="3" />
            <path d="M22 54 L29 12 M42 54 L35 12 M32 50v-5 M32 38v-5 M32 26v-4" stroke="currentColor" strokeWidth="3" strokeLinecap="round" fill="none" />
          </svg>
        </div>
        <h1 className="boot-title">ROADBOUND</h1>
        <div className="boot-sub">An open-road motorcycle adventure</div>
        <div className="boot-press">Press any key / click to start</div>
      </div>
      <div className="boot-foot">Best with headphones · Keyboard, mouse or gamepad</div>
    </div>
  );
}

// ── Main menu ────────────────────────────────────────────────────────────────
/** Any progress worth protecting (riding via Map Selection doesn't set save.started). */
function hasProgress() {
  return save.started || totalPoints() > 0 || save.achievements.length > 0 || save.odometerKm > 0 || Object.values(save.maps).some((m) => m.visited);
}

export function MainMenu({ game }: G) {
  useRev();
  const [confirm, setConfirm] = useState(false);
  const bike = BIKE_BY_ID[save.selectedBike];
  const last = MAP_BY_ID[save.lastMap];
  const unlocked = MAPS.filter((m) => isUnlocked(m.id)).length;
  const items: { label: string; sub: string; act: () => void; show: boolean }[] = [
    { label: 'Continue', sub: last ? `Back to ${last.name}` : 'Pick up where you left off', act: () => game.continueGame(), show: save.started },
    { label: 'New Game', sub: 'A fresh garage and empty maps', act: () => (hasProgress() ? setConfirm(true) : game.newGame()), show: true },
    { label: 'Map Selection', sub: `${unlocked} of ${MAPS.length} roads open`, act: () => store.set({ screen: 'maps' }), show: true },
    { label: 'Garage', sub: 'Bikes, paint and upgrades', act: () => game.enterGarage(), show: true },
    { label: 'Settings', sub: 'Graphics, handling, camera, audio', act: () => store.set({ screen: 'settings' }), show: true },
    { label: 'Controls', sub: 'Keyboard and gamepad', act: () => store.set({ screen: 'controls' }), show: true },
    { label: 'Credits', sub: 'Who made what', act: () => store.set({ screen: 'credits' }), show: true },
  ];
  const shown = items.filter((i) => i.show);
  return (
    <div className="screen menu" data-nav-root>
      <div className="menu-shade" />
      <div className="menu-col ia">
        <div className="menu-brand">
          <div className="eyebrow">Open roads · 道はつづく</div>
          <h1 className="brand">ROADBOUND</h1>
        </div>
        <nav className="menu-list">
          {shown.map((it, i) => (
            <button
              key={it.label}
              type="button"
              className={`menu-item ${i === 0 ? 'lead' : ''}`}
              data-autofocus={i === 0 ? '' : undefined}
              onClick={() => {
                audio.click();
                it.act();
              }}
            >
              <span className="mi-label">{it.label}</span>
              <span className="mi-sub">{it.sub}</span>
            </button>
          ))}
        </nav>
        <MusicPlayer compact />
      </div>
      <aside className="menu-card panel ia">
        <div className="mc-row">
          <span className="mc-label">Wallet</span>
          <CashChip value={save.cash} />
        </div>
        <div className="mc-row">
          <span className="mc-label">Completion</span>
          <b className="mc-big">{overallPercent()}%</b>
        </div>
        <div className="mc-row">
          <span className="mc-label">Completion points</span>
          <b>{totalPoints()}</b>
        </div>
        <div className="mc-bike">
          <span className="mc-label">Riding</span>
          <b>{bike?.name ?? '—'}</b>
          <small>{bike?.family}</small>
        </div>
      </aside>
      {confirm && <ConfirmNew onCancel={() => setConfirm(false)} onConfirm={() => game.newGame()} />}
    </div>
  );
}

function ConfirmNew({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }) {
  useBack(onCancel, true);
  useAutoFocus('confirm');
  return (
    <div className="modal-wrap ia" data-nav-root>
      <div className="modal panel pop" role="dialog" aria-modal="true" aria-labelledby="ng-title">
        <div className="eyebrow">New game</div>
        <h2 id="ng-title">Start over?</h2>
        <p>This erases your cash, bikes, upgrades and map progress on this device. Your settings are kept.</p>
        <div className="row">
          <button type="button" className="btn" data-autofocus onClick={onCancel}>
            Keep my save
          </button>
          <button type="button" className="btn accent" onClick={onConfirm}>
            Erase & start
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Loading ──────────────────────────────────────────────────────────────────
const TIPS = [
  'Riding through a new stretch of road counts toward the map’s Roads score.',
  'Get off the bike with F to find places you can only reach on foot.',
  'Open the map with Tab to track an activity — its marker appears on the minimap.',
  'Workshops repair damage and sell upgrades. Look for the wrench icon.',
  'Running low? Stop next to a pump and press F to refuel.',
  'Finishing a map to 100% earns cash and a unique paint colour.',
  'Prefer a clutch and gears? Switch to Manual in Settings → Handling.',
  'Press P for photo mode. Photo challenges complete when you capture at the right spot.',
  'T changes the time of day and Y the weather while you ride.',
];

export function Loading() {
  const text = useStore((s) => s.loadingText);
  const p = useStore((s) => s.loadingProgress);
  const [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]);
  return (
    <div className="screen loading ia">
      <div className="load-inner">
        <div className="eyebrow">Heading out to</div>
        <div className="load-name">{text || 'The open road'}</div>
        <div className="load-bar">
          <i style={{ width: `${Math.round(Math.max(0.04, p) * 100)}%` }} />
        </div>
        <div className="load-tip">
          <b>Tip</b> {tip}
        </div>
      </div>
    </div>
  );
}

// ── Controls ─────────────────────────────────────────────────────────────────
type Row = [string, string[], string];
const RIDE_ROWS: Row[] = [
  ['Throttle', ['W', '↑'], 'RT'],
  ['Brake', ['S', '↓'], 'LT'],
  ['Steer', ['A', 'D', '←', '→'], 'Left stick'],
  ['Rear brake', ['Space'], 'A'],
  ['Shift up / down (manual)', ['E', 'Q'], 'RB / LB'],
  ['Clutch (clutch assist off)', ['Left Shift'], 'Right-stick click'],
  ['Engine on / off', ['R'], 'D-pad up'],
  ['Get off / use', ['F'], 'X'],
  ['Horn', ['G'], 'B'],
  ['Headlights', ['L'], 'D-pad down'],
  ['Indicators left / right', ['Z', 'X'], 'D-pad left / right'],
  ['Change camera', ['C'], 'Y'],
  ['Reset bike to road', ['Backspace'], 'Left-stick click'],
  ['Map', ['Tab'], 'Back'],
  ['Photo mode', ['P'], '—'],
  ['Time of day / weather', ['T', 'Y'], '—'],
  ['Music on-off / next track', ['M', 'N'], '—'],
  ['Mission tracker', ['J'], '—'],
  ['Pause', ['Esc'], 'Start'],
];
const WALK_ROWS: Row[] = [
  ['Move', ['W', 'A', 'S', 'D'], 'Left stick'],
  ['Look around', ['Mouse drag'], 'Right stick'],
  ['Zoom', ['Mouse wheel'], '—'],
  ['Sprint', ['Shift'], 'RT / left-stick click'],
  ['Jump', ['Space'], 'A'],
  ['Interact / get on the bike', ['F', 'E'], 'X'],
  ['Map', ['Tab'], 'Back'],
  ['Photo mode', ['P'], '—'],
  ['Pause', ['Esc'], 'Start'],
];

function ControlTable({ title, rows }: { title: string; rows: Row[] }) {
  return (
    <section className="ctl-card panel">
      <h2>{title}</h2>
      <table className="ctl">
        <thead>
          <tr>
            <th>Action</th>
            <th>Keyboard</th>
            <th>Gamepad</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([a, keys, pad]) => (
            <tr key={a}>
              <td>{a}</td>
              <td>
                {keys.map((k) => (
                  <KeyCap key={k} k={k} wide={k.length > 2} />
                ))}
              </td>
              <td className="pad">{pad}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function useReturnTo() {
  const [to] = useState<Screen>(() => {
    const p = store.get().prevScreen;
    return p === 'paused' ? 'paused' : 'menu';
  });
  return to;
}

export function Controls() {
  const to = useReturnTo();
  const back = () => store.set({ screen: to });
  useBack(back);
  return (
    <div className={`screen page ia ${to === 'paused' ? 'over-world' : ''}`} data-nav-root>
      <ScreenHeader eyebrow="操作 · How to ride" title="Controls" onBack={back} />
      <div className="page-body ctl-grid">
        <ControlTable title="Riding" rows={RIDE_ROWS} />
        <div className="ctl-side">
          <ControlTable title="On foot" rows={WALK_ROWS} />
          <div className="ctl-card panel menus-help">
            <h2>Menus</h2>
            <p>
              <KeyCap k="↑" />
              <KeyCap k="↓" />
              <KeyCap k="←" />
              <KeyCap k="→" /> or the D-pad to move · <KeyCap k="Enter" wide /> or <b>A</b> to choose · <KeyCap k="Esc" wide /> or <b>B</b> to go back
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Credits ──────────────────────────────────────────────────────────────────
export function Credits() {
  const to = useReturnTo();
  const back = () => store.set({ screen: to });
  useBack(back);
  return (
    <div className="screen page ia" data-nav-root>
      <ScreenHeader eyebrow="クレジット" title="Credits" onBack={back} />
      <div className="page-body credits-body">
        <section className="panel credits">
          <h2 className="brand small">ROADBOUND</h2>
          <p className="lede">A compact open-road motorcycle adventure: ride, wander on foot, discover places, and fill in the map.</p>
          <h3>Motorcycles</h3>
          <p>Original low-poly designs inspired by classic American V-twin cruisers. They are not licensed by, affiliated with, or endorsed by any motorcycle manufacturer, and no trademarks or logos are used.</p>
          <h3>Music</h3>
          <p>Original instrumental tracks generated with ElevenLabs Music.</p>
          <h3>Engine & effects</h3>
          <p>The V-twin engine, horn, indicators and ambience are synthesised live with the Web Audio API.</p>
          <h3>Technology</h3>
          <p>Built with Three.js and React, written in TypeScript and bundled with Vite.</p>
          <button type="button" className="btn" data-autofocus onClick={back}>
            Back
          </button>
        </section>
      </div>
    </div>
  );
}
