// Small shared UI pieces: segmented control, slider, key cap, music player,
// upgrade list (garage + workshop), screen header.
import { useEffect, useRef, type ReactNode } from 'react';
import type { Game } from '../game/Game';
import { useStore } from './store';
import { audio } from '../game/audio/AudioManager';
import { save } from '../game/save';
import { UPGRADES, repairPrice } from '../game/systems/Upgrades';
import { Icon } from './icons';
import { yen, useRev } from './util';

export type G = { game: Game };

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map(([v, l]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          className={value === v ? 'on' : ''}
          onClick={() => {
            if (value !== v) audio.click();
            onChange(v);
          }}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ value, onChange, label, on = 'On', off = 'Off' }: { value: boolean; onChange: (v: boolean) => void; label?: string; on?: string; off?: string }) {
  return <Seg<'on' | 'off'> label={label} value={value ? 'on' : 'off'} options={[['on', on], ['off', off]]} onChange={(v) => onChange(v === 'on')} />;
}

const KNOB = 11; // knob radius = horizontal inset of the rail (px)

/** A focusable slider: drag with the mouse, ←/→ (keyboard or D-pad) to adjust. */
export function Slider({ value, min, max, step, onChange, label, format }: { value: number; min: number; max: number; step: number; onChange: (v: number) => void; label: string; format?: (v: number) => string }) {
  const ref = useRef<HTMLButtonElement>(null);
  const live = useRef({ value, onChange });
  live.current = { value, onChange };
  const snap = (v: number) => {
    const s = Math.round((v - min) / step) * step + min;
    return Number(Math.min(max, Math.max(min, s)).toFixed(4));
  };
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const h = (e: Event) => {
      const d = (e as CustomEvent<number>).detail;
      const n = snap(live.current.value + d * step);
      if (n !== live.current.value) live.current.onChange(n);
    };
    el.addEventListener('navadjust', h);
    return () => el.removeEventListener('navadjust', h);
  }, [min, max, step]);
  const fromX = (x: number) => {
    const r = ref.current!.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (x - r.left - KNOB) / Math.max(1, r.width - KNOB * 2)));
    const n = snap(min + f * (max - min));
    if (n !== live.current.value) onChange(n);
  };
  const f = (value - min) / (max - min);
  return (
    <div className="slider">
      <button
        ref={ref}
        type="button"
        className="slider-track"
        data-nav-adjust=""
        role="slider"
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          fromX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) fromX(e.clientX);
        }}
        onKeyDown={(e) => {
          if (e.code === 'Home') onChange(min);
          if (e.code === 'End') onChange(max);
        }}
      >
        <span className="rail">
          <span className="fill" style={{ width: `${f * 100}%` }} />
        </span>
        <span className="knob-lane">
          <span className="knob" style={{ left: `${f * 100}%` }} />
        </span>
      </button>
      <span className="slider-val">{format ? format(value) : value}</span>
    </div>
  );
}

export function KeyCap({ k, wide = false }: { k: string; wide?: boolean }) {
  return <span className={`keycap ${wide ? 'wide' : ''}`}>{k}</span>;
}

export function MusicPlayer({ compact = false }: { compact?: boolean }) {
  const title = useStore((s) => s.musicTrack.title);
  const mood = useStore((s) => s.musicTrack.mood);
  const playing = useStore((s) => s.musicTrack.playing);
  return (
    <div className={`music ${compact ? 'compact' : ''}`}>
      <span className={`music-ico ${playing ? 'on' : ''}`}>
        <Icon name="note" size={16} />
      </span>
      <div className="music-info">
        <b>{title || 'Radio off'}</b>
        <small>{playing ? mood || 'Original soundtrack' : 'Music paused'}</small>
      </div>
      <div className="music-btns">
        <button type="button" className="icon-btn" aria-label="Previous track" onClick={() => audio.prev()}>
          ⏮
        </button>
        <button type="button" className="icon-btn" aria-label={playing ? 'Pause music' : 'Play music'} onClick={() => audio.toggleMusic()}>
          {playing ? '⏸' : '▶'}
        </button>
        <button type="button" className="icon-btn" aria-label="Next track" onClick={() => audio.next(false)}>
          ⏭
        </button>
      </div>
    </div>
  );
}

export function ScreenHeader({ eyebrow, title, onBack, backLabel = 'Back', right }: { eyebrow: string; title: string; onBack?: () => void; backLabel?: string; right?: ReactNode }) {
  return (
    <header className="screen-head">
      <div className="head-left">
        {onBack && (
          <button type="button" className="btn ghost back" onClick={onBack}>
            ← {backLabel}
          </button>
        )}
        <div>
          <div className="eyebrow">{eyebrow}</div>
          <h1 className="screen-title">{title}</h1>
        </div>
      </div>
      {right && <div className="head-right">{right}</div>}
    </header>
  );
}

export function CashChip({ value }: { value: number }) {
  return (
    <span className="cash-chip">
      <Icon name="coin" size={16} />
      {yen(value)}
    </span>
  );
}

export function Bar({ value, tone = 'accent' }: { value: number; tone?: 'accent' | 'green' | 'gold' | 'warn' }) {
  return (
    <span className={`bar ${tone}`}>
      <i style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </span>
  );
}

/** Upgrade rows + repair for one bike (garage tab and workshop overlay). */
export function UpgradeList({ game, bikeId, showRepair = true }: G & { bikeId: string; showRepair?: boolean }) {
  useRev();
  useStore((s) => s.hud.cash);
  const info = game.bikeInfo(bikeId);
  const cash = save.cash;
  const dmg = info.damage;
  const rp = repairPrice(dmg);
  return (
    <div className="upgrades">
      {showRepair && (
        <div className={`upg-row repair ${dmg > 0.001 ? 'hurt' : ''}`}>
          <div className="upg-ico">
            <Icon name="wrench" size={20} />
          </div>
          <div className="upg-body">
            <div className="upg-name">
              Repairs <span className="muted">· damage {Math.round(dmg * 100)}%</span>
            </div>
            <Bar value={1 - dmg} tone={dmg > 0.5 ? 'warn' : 'green'} />
          </div>
          <button type="button" className="btn small" disabled={dmg <= 0.001 || cash < rp} onClick={() => game.repairBike(bikeId)}>
            {dmg <= 0.001 ? 'Like new' : `Repair ${yen(rp)}`}
          </button>
        </div>
      )}
      {UPGRADES.map((u) => {
        const lvl = info.upgrades[u.key] ?? 0;
        const maxed = lvl >= 3;
        const price = maxed ? 0 : u.prices[lvl];
        return (
          <div className="upg-row" key={u.key}>
            <div className="upg-body">
              <div className="upg-name">
                {u.name}
                <span className="pips" aria-label={`Level ${lvl} of 3`}>
                  {[0, 1, 2].map((i) => (
                    <i key={i} className={i < lvl ? 'on' : ''} />
                  ))}
                </span>
              </div>
              <div className="upg-desc">
                {maxed ? (
                  <>
                    <b>{u.levels[2]}</b> · fully upgraded
                  </>
                ) : (
                  <>
                    Next: <b>{u.levels[lvl]}</b> · {u.desc}
                  </>
                )}
              </div>
            </div>
            <button type="button" className={`btn small ${!maxed && cash >= price ? 'accent' : ''}`} disabled={maxed || cash < price} onClick={() => game.buyUpgrade(bikeId, u.key)}>
              {maxed ? 'Maxed' : yen(price)}
            </button>
          </div>
        );
      })}
    </div>
  );
}
