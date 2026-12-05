// Pause menu and the progress panel (per-map completion + achievements).
import { useState } from 'react';
import { store, useStore } from '../store';
import { audio } from '../../game/audio/AudioManager';
import { save } from '../../game/save';
import { ACHIEVEMENTS } from '../../game/achievements';
import { breakdown, isUnlocked, overallPercent, totalPoints } from '../../game/systems/Progress';
import { MAPS } from '../../game/world/maps';
import { Bar, CashChip, MusicPlayer, type G } from '../components';
import { useAutoFocus, useBack } from '../nav';
import { useRev, yen } from '../util';

export function Pause({ game }: G) {
  useRev();
  const [view, setView] = useState<'main' | 'progress'>('main');
  const mode = useStore((s) => s.hud.mode);
  const mapName = useStore((s) => s.hud.mapName);
  const completion = useStore((s) => s.hud.completion);
  useBack(() => game.resume());
  useAutoFocus(view);

  const act = (fn: () => void) => () => {
    audio.click();
    fn();
  };

  return (
    <div className="modal-wrap ia" data-nav-root>
      {view === 'main' ? (
        <div className="modal panel pause pop" role="dialog" aria-modal="true" aria-label="Paused">
          <div className="pause-head">
            <div>
              <div className="eyebrow">一時停止 · Paused</div>
              <h2>{mapName || 'Paused'}</h2>
            </div>
            <div className="pause-stats">
              <span className="pill">{completion}% explored</span>
              <CashChip value={save.cash} />
            </div>
          </div>
          <div className="pause-grid">
            <button type="button" className="btn accent big wide" data-autofocus onClick={act(() => game.resume())}>
              Resume
            </button>
            <button type="button" className="btn" onClick={act(() => game.openMapView())}>
              Map
            </button>
            <button type="button" className="btn" onClick={act(() => setView('progress'))}>
              Progress
            </button>
            {mode === 'walk' && (
              <button type="button" className="btn" onClick={act(() => game.recoverBike())}>
                Recover bike
              </button>
            )}
            {mode !== 'walk' && (
              <button
                type="button"
                className="btn"
                onClick={act(() => {
                  game.respawnBike('Bike reset');
                  game.resume();
                })}
              >
                Reset bike to road
              </button>
            )}
            <button type="button" className="btn" onClick={act(() => store.set({ screen: 'settings' }))}>
              Settings
            </button>
            <button type="button" className="btn" onClick={act(() => store.set({ screen: 'controls' }))}>
              Controls
            </button>
            <button type="button" className="btn" onClick={act(() => game.enterGarage())}>
              Garage
            </button>
            <button type="button" className="btn ghost" onClick={act(() => game.enterMenu())}>
              Main menu
            </button>
          </div>
          <MusicPlayer compact />
          <p className="pause-note">Progress is saved automatically.</p>
        </div>
      ) : (
        <ProgressPanel onBack={() => setView('main')} />
      )}
    </div>
  );
}

function ProgressPanel({ onBack }: { onBack: () => void }) {
  useBack(onBack, true);
  useAutoFocus('progress');
  const got = ACHIEVEMENTS.filter((a) => save.achievements.includes(a.id)).length;
  return (
    <div className="modal panel progress pop" role="dialog" aria-modal="true" aria-label="Progress">
      <div className="pause-head">
        <div>
          <div className="eyebrow">進捗 · Progress</div>
          <h2>
            {overallPercent()}% <span className="muted small">overall · {totalPoints()} completion points</span>
          </h2>
        </div>
        <button type="button" className="btn" data-autofocus onClick={onBack}>
          ← Back
        </button>
      </div>
      <div className="progress-cols">
        <section>
          <h3>Maps</h3>
          <ul className="prog-maps">
            {MAPS.map((m) => {
              const b = breakdown(m.id);
              const open = isUnlocked(m.id);
              return (
                <li key={m.id} className={open ? '' : 'locked'}>
                  <span className="dot" style={{ background: m.color }} />
                  <span className="pm-name">
                    {m.name}
                    <small>{open ? `${b.locations[0]} places · ${b.activities[0]} activities · ${b.secrets[0]} charms` : `Unlocks at ${m.unlock} points`}</small>
                  </span>
                  <Bar value={b.percent / 100} tone={b.percent >= 100 ? 'gold' : 'accent'} />
                  <b>{open ? `${b.percent}%` : '—'}</b>
                </li>
              );
            })}
          </ul>
        </section>
        <section>
          <h3>
            Achievements <span className="muted">
              {got}/{ACHIEVEMENTS.length}
            </span>
          </h3>
          <ul className="ach-list">
            {ACHIEVEMENTS.map((a) => {
              const on = save.achievements.includes(a.id);
              return (
                <li key={a.id} className={on ? 'on' : ''}>
                  <span className="ach-mark">{on ? '✓' : ''}</span>
                  <span>
                    <b>{a.title}</b>
                    <small>
                      {a.desc}
                      {a.cash ? ` · ${yen(a.cash)}` : ''}
                    </small>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
