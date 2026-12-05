// In-world HUD. Every widget subscribes to its own narrow slice of the store so
// the ~10 Hz HUD updates only re-render what changed.
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../store';
import { save } from '../../game/save';
import { KeyCap, type G } from '../components';
import { Icon } from '../icons';
import { fmtTime, useRev, yen } from '../util';
import { Minimap } from './Minimap';

export function Hud({ game }: G) {
  const mode = useStore((s) => s.hud.mode);
  // During dialogs / shop overlays only the top of the HUD stays visible.
  const full = useStore((s) => s.screen === 'play');
  return (
    <div className="hud">
      <TopLeft />
      <div className="hud-tr">
        <div className="minimap">
          <Minimap game={game} />
        </div>
        <Explored />
        <Cash />
      </div>
      {full && mode === 'ride' && <RideCluster />}
      {full && mode === 'walk' && <WalkChip />}
      {full && mode === 'crash' && (
        <div className="hud-chip crash">
          <span className="dot" /> Crashed!
        </div>
      )}
      {full && (
        <>
          <CameraFlash />
          <PromptLine />
          <HintLine />
          <MusicChip />
        </>
      )}
    </div>
  );
}

// ── top-left: map name + objective tracker ───────────────────────────────────
function TopLeft() {
  const mapName = useStore((s) => s.hud.mapName);
  const tod = useStore((s) => s.hud.timeOfDay);
  const weather = useStore((s) => s.hud.weather);
  useRev();
  const show = save.settings.tracker;
  return (
    <div className="hud-tl">
      <div className="hud-place">
        <b>{mapName}</b>
        {(tod || weather) && (
          <span>
            {tod}
            {tod && weather ? ' · ' : ''}
            {weather}
          </span>
        )}
      </div>
      {show && <Objective />}
    </div>
  );
}

function Objective() {
  const o = useStore((s) => s.objective);
  if (!o) return null;
  return (
    <div className="objective">
      <div className="obj-title">{o.title}</div>
      {o.detail && <div className="obj-detail">{o.detail}</div>}
      {(o.distance != null || o.timer != null) && (
        <div className="obj-meta">
          {o.distance != null && (
            <span className="obj-dist">
              {o.distance >= 1000 ? `${(o.distance / 1000).toFixed(1)} km` : `${Math.round(o.distance)} m`}
            </span>
          )}
          {o.timer != null && <span className="obj-timer">{fmtTime(o.timer)}</span>}
        </div>
      )}
    </div>
  );
}

// ── top-right ────────────────────────────────────────────────────────────────
function Explored() {
  const c = useStore((s) => s.hud.completion);
  return (
    <div className="explored">
      <span>Map explored</span>
      <b>{Math.round(c)}%</b>
      <i className="explored-bar">
        <i style={{ width: `${Math.max(0, Math.min(100, c))}%` }} />
      </i>
    </div>
  );
}

function Cash() {
  const cash = useStore((s) => s.hud.cash);
  return <div className="hud-cash">{yen(cash)}</div>;
}

// ── riding cluster ───────────────────────────────────────────────────────────
function RideCluster() {
  return (
    <div className="cluster">
      <Indicator side={-1} />
      <Tach />
      <div className="cluster-side">
        <Gear />
        <Fuel />
        <Damage />
        <Status />
      </div>
      <Indicator side={1} />
    </div>
  );
}

const START = 135;
const SWEEP = 270;
const CX = 100;
const CY = 100;
function arc(r: number, a0: number, a1: number) {
  const p = (a: number) => [CX + r * Math.cos((a * Math.PI) / 180), CY + r * Math.sin((a * Math.PI) / 180)];
  const [x0, y0] = p(a0);
  const [x1, y1] = p(a1);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

function Tach() {
  const speed = useStore((s) => Math.round(s.hud.speed));
  const rpm = useStore((s) => Math.round(s.hud.rpm / 50) * 50);
  const redline = useStore((s) => s.hud.redline);
  const limiter = useStore((s) => s.hud.limiter);
  const engineOn = useStore((s) => s.hud.engineOn);
  const max = Math.max(1000, Math.ceil((redline * 1.12) / 1000) * 1000);
  const f = Math.min(1, Math.max(0, rpm / max));
  const red = redline / max;
  const hot = rpm >= redline * 0.92;
  const ticks = Math.round(max / 1000);
  return (
    <div className={`tach ${limiter ? 'limiter' : ''} ${engineOn ? '' : 'off'}`}>
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <circle cx={CX} cy={CY} r="94" className="tach-face" />
        <path d={arc(80, START, START + SWEEP)} className="tach-rail" />
        <path d={arc(80, START + SWEEP * red, START + SWEEP)} className="tach-red" />
        {f > 0.003 && <path d={arc(80, START, START + SWEEP * f)} className={`tach-fill ${hot ? 'hot' : ''}`} />}
        {Array.from({ length: ticks + 1 }, (_, i) => {
          const a = ((START + (SWEEP * i) / ticks) * Math.PI) / 180;
          const lbl = i;
          return (
            <g key={i}>
              <line x1={CX + 68 * Math.cos(a)} y1={CY + 68 * Math.sin(a)} x2={CX + 73 * Math.cos(a)} y2={CY + 73 * Math.sin(a)} className={i * 1000 >= redline ? 'tick red' : 'tick'} />
              <text x={CX + 58 * Math.cos(a)} y={CY + 4 + 58 * Math.sin(a)} className="tick-lbl" textAnchor="middle">
                {lbl}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="tach-speed">{speed}</div>
      <div className="tach-unit">km/h</div>
      <div className="tach-rpm">×1000 rpm</div>
      {!engineOn && (
        <div className="engine-off">
          Engine off <KeyCap k="R" />
        </div>
      )}
    </div>
  );
}

function Gear() {
  const gear = useStore((s) => s.hud.gear);
  const box = useStore((s) => s.hud.gearbox);
  const clutch = useStore((s) => s.hud.clutch);
  return (
    <div className="gear">
      <span className={`gear-val ${gear === 'N' ? 'neutral' : ''}`}>{gear}</span>
      <span className="gear-tags">
        <span className={`gb ${box === 'M' ? 'manual' : ''}`}>{box}</span>
        {clutch && <span className="clutch">Clutch</span>}
      </span>
    </div>
  );
}

function Fuel() {
  const fuel = useStore((s) => Math.round(s.hud.fuel * 100));
  const low = fuel < 15;
  return (
    <div className={`gauge ${low ? 'low' : ''}`} title="Fuel">
      <Icon name="fuel" size={15} />
      <span className="g-bar">
        <i style={{ width: `${fuel}%` }} />
      </span>
      <b>{fuel}%</b>
    </div>
  );
}

function Damage() {
  const dmg = useStore((s) => Math.round(s.hud.damage * 100));
  if (dmg <= 5) return null;
  return (
    <div className={`gauge dmg ${dmg > 50 ? 'low' : ''}`} title="Damage">
      <Icon name="wrench" size={15} />
      <span className="g-bar">
        <i style={{ width: `${dmg}%` }} />
      </span>
      <b>{dmg}%</b>
    </div>
  );
}

function Status() {
  const lights = useStore((s) => s.hud.headlights);
  const engineOn = useStore((s) => s.hud.engineOn);
  const braking = useStore((s) => s.hud.braking);
  return (
    <div className="status">
      <span className={`st ${engineOn ? 'on green' : ''}`} title="Engine (R)">
        <Icon name="engine" size={16} />
      </span>
      <span className={`st ${lights ? 'on blue' : ''}`} title="Headlights (L)">
        <Icon name="headlight" size={16} />
      </span>
      <span className={`st brake ${braking ? 'on red' : ''}`} title="Brake">
        B
      </span>
    </div>
  );
}

function Indicator({ side }: { side: -1 | 1 }) {
  const on = useStore((s) => s.hud.indicator === side && s.hud.indicatorBlink);
  const armed = useStore((s) => s.hud.indicator === side);
  return (
    <span className={`blinker ${side < 0 ? 'left' : 'right'} ${armed ? 'armed' : ''} ${on ? 'on' : ''}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" width="26" height="26">
        <path d={side < 0 ? 'M3 12l8-7v4h10v6H11v4z' : 'M21 12l-8-7v4H3v6h10v4z'} />
      </svg>
    </span>
  );
}

// ── walking / misc ───────────────────────────────────────────────────────────
function WalkChip() {
  const sprint = useStore((s) => s.hud.sprint);
  return (
    <div className="walk-hud">
      <div className="hud-chip">
        <Icon name="walk" size={16} /> On foot
      </div>
      {sprint && <div className="hud-chip sprint">Sprinting</div>}
    </div>
  );
}

function CameraFlash() {
  const cam = useStore((s) => s.hud.camera);
  const mode = useStore((s) => s.hud.mode);
  const [show, setShow] = useState(false);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setShow(true);
    const id = setTimeout(() => setShow(false), 1600);
    return () => clearTimeout(id);
  }, [cam]);
  if (mode !== 'ride') return null;
  return <div className={`cam-flash ${show ? 'show' : ''}`}>Camera · {cam}</div>;
}

function PromptLine() {
  const key = useStore((s) => s.prompt?.key);
  const text = useStore((s) => s.prompt?.text);
  if (!text) return null;
  return (
    <div className="prompt">
      <KeyCap k={key || 'F'} />
      <span>{text}</span>
    </div>
  );
}

function HintLine() {
  const hint = useStore((s) => s.hint);
  if (!hint) return null;
  return (
    <div className="hint" key={hint}>
      {hint}
    </div>
  );
}

function MusicChip() {
  const title = useStore((s) => s.musicTrack.title);
  const playing = useStore((s) => s.musicTrack.playing);
  const [fresh, setFresh] = useState(true);
  useEffect(() => {
    setFresh(true);
    const id = setTimeout(() => setFresh(false), 6000);
    return () => clearTimeout(id);
  }, [title, playing]);
  if (!title || !playing) return null;
  return (
    <div className={`music-chip ${fresh ? 'fresh' : ''}`}>
      <Icon name="note" size={14} />
      <span>{title}</span>
    </div>
  );
}
