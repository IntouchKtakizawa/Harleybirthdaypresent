// Map selection: the eight roads, completion and unlock state.
import { useState } from 'react';
import { store, type Screen } from '../store';
import { audio } from '../../game/audio/AudioManager';
import { save } from '../../game/save';
import { breakdown, isUnlocked, totalPoints, MAP_REWARD } from '../../game/systems/Progress';
import { MAPS } from '../../game/world/maps';
import { Bar, CashChip, ScreenHeader, type G } from '../components';
import { useBack } from '../nav';
import { useRev } from '../util';

const frac = ([d, t]: [number, number]) => (t > 0 ? `${d}/${t}` : d > 0 ? `${d}/?` : '?');

export function Maps({ game }: G) {
  useRev();
  const [to] = useState<Screen>(() => (store.get().prevScreen === 'garage' ? 'garage' : 'menu'));
  const back = () => store.set({ screen: to });
  useBack(back);
  const pts = totalPoints();
  return (
    <div className={`screen page ia ${to === 'garage' ? 'over-world' : ''}`} data-nav-root>
      <ScreenHeader
        eyebrow="地図 · Choose a road"
        title="Map Selection"
        onBack={back}
        right={
          <>
            <span className="head-stat">
              <small>Completion points</small>
              <b>{pts}</b>
            </span>
            <CashChip value={save.cash} />
          </>
        }
      />
      <div className="page-body">
        <div className="map-grid">
          {MAPS.map((m, i) => {
            const open = isUnlocked(m.id);
            const b = breakdown(m.id);
            const done = b.percent >= 100;
            const reward = MAP_REWARD[m.id];
            return (
              <button
                key={m.id}
                type="button"
                className={`map-card ${open ? '' : 'locked'} ${done ? 'done' : ''}`}
                style={{ ['--mc' as string]: m.color }}
                data-autofocus={(save.lastMap === m.id && open) || (i === 0 && !open) ? '' : undefined}
                aria-disabled={!open}
                onClick={() => {
                  if (!open) {
                    audio.error();
                    return;
                  }
                  audio.click();
                  void game.loadMap(m.id);
                }}
              >
                <div className="mc-art">
                  <span className="mc-ja">{m.nameJa}</span>
                  <span className="mc-pct">{open ? `${b.percent}%` : 'Locked'}</span>
                </div>
                <div className="mc-body">
                  <h3>{m.name}</h3>
                  <p className="mc-blurb">{m.blurb}</p>
                  {open ? (
                    <>
                      <Bar value={b.percent / 100} tone={done ? 'gold' : 'accent'} />
                      <div className="mc-counts">
                        <span>Places {frac(b.locations)}</span>
                        <span>Roads {frac(b.roads)}</span>
                        <span>Activities {frac(b.activities)}</span>
                        <span>Charms {frac(b.secrets)}</span>
                      </div>
                      {reward && <div className="mc-reward">{done ? `Complete · ${reward.paintName} paint unlocked` : `100% reward: ¥${reward.cash.toLocaleString('en-US')} + ${reward.paintName} paint`}</div>}
                    </>
                  ) : (
                    <div className="mc-lock">
                      Unlocks at <b>{m.unlock}</b> completion points (you have {pts})
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
        <p className="page-note">Completion points are the sum of every map’s completion percentage. Explore further to open new roads.</p>
      </div>
    </div>
  );
}
