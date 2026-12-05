import { useEffect, useRef, useState } from 'react';
import type { Game } from '../game/Game';
import { WORLDS, TOTAL_TOKENS } from '../game/Game';
import { useStore, store } from './store';
import { audio, TRACKS } from '../game/audio/AudioManager';
import { save, persist, resetProgress, type Quality, type SubLang } from '../game/save';
import { BIKE_BY_ID, PAINT_SWATCHES } from '../game/bikes/catalog';
import { getCustom } from '../game/bikes/BikeModel';
import { CHAPTERS, FINAL_MESSAGE, FINAL_SIGN, CATCHPHRASE, ACHIEVEMENTS } from '../game/story';
import { VOICE_LINES } from '../data/voiceScript';
import type { TimeOfDay, Weather } from '../game/world/Environment';

type G = { game: Game };

export function App({ game }: G) {
  const screen = useStore((s) => s.screen);
  const started = useStore((s) => s.started);
  return (
    <>
      {screen === 'boot' && <Boot game={game} />}
      {screen === 'menu' && <MainMenu game={game} />}
      {screen === 'garage' && <GarageUI game={game} />}
      {screen === 'worlds' && <WorldSelect game={game} />}
      {screen === 'journey' && <Journey game={game} />}
      {screen === 'settings' && <Settings game={game} />}
      {screen === 'credits' && <Credits />}
      {screen === 'loading' && <Loading />}
      {(screen === 'ride' || screen === 'paused' || screen === 'chapterClear') && <Hud game={game} />}
      {screen === 'paused' && <Pause game={game} />}
      {screen === 'chapterClear' && <ChapterClear game={game} />}
      {screen === 'photo' && <PhotoBar game={game} />}
      {screen === 'finale' && <Finale game={game} />}
      {started && <FpsMeter />}
      {started && <Subtitles />}
      {started && <Toasts />}
      <ChapterCard />
    </>
  );
}

function back(to: 'menu' = 'menu') {
  store.set({ screen: to });
}

// ── Boot ─────────────────────────────────────────────────────────────────────
function Boot({ game }: G) {
  const go = () => {
    audio.init();
    audio.preloadVoices(VOICE_LINES.map((l) => l.id));
    store.set({ started: true });
    game.enterMenu();
    setTimeout(() => audio.voice('narr_title'), 1400);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') go();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });
  return (
    <div className="screen boot ia" onClick={go} role="button" tabIndex={0} aria-label="Press to start">
      <div className="badge">49</div>
      <h1>HARLEY BIRTHDAY</h1>
      <div className="sub">49 Years. Endless Roads.</div>
      <div className="press">Click or press Enter to start the engine</div>
      <div className="note">Best with headphones · Built for Dad · Made with love by Kenta</div>
    </div>
  );
}

// ── Main menu ────────────────────────────────────────────────────────────────
function MainMenu({ game }: G) {
  const items: { label: string; jp: string; act: () => void }[] = [
    { label: 'Start Riding', jp: '走りに行く', act: () => game.rideFromGarage('world') },
    { label: 'My Garage', jp: 'マイガレージ', act: () => game.enterGarage() },
    { label: 'Explore the World', jp: '世界を走る', act: () => store.set({ screen: 'worlds' }) },
    { label: 'Birthday Journey', jp: 'バースデー・ジャーニー', act: () => store.set({ screen: 'journey' }) },
    { label: 'Settings', jp: '設定', act: () => store.set({ screen: 'settings' }) },
    { label: 'Credits', jp: 'クレジット', act: () => store.set({ screen: 'credits' }) },
  ];
  const bike = BIKE_BY_ID[save.selectedBike];
  return (
    <div className="screen menu fade-in">
      <div className="menu-left">
        <div className="title-block">
          <div className="eyebrow">A birthday present · Dec 7, 2026</div>
          <h1>
            HARLEY
            <br />
            BIRTHDAY
          </h1>
          <div className="tag">49 Years. Endless Roads.</div>
          <div className="love">Built for Dad. Made with love by Kenta.</div>
        </div>
        <div className="menu-list">
          {items.map((it, i) => (
            <button key={it.label} className={`menu-item ${i === 0 ? 'lead' : ''}`} onClick={() => { audio.click(); it.act(); }}>
              <span className="num">0{i + 1}</span>
              {it.label}
              <span className="jp">{it.jp}</span>
            </button>
          ))}
        </div>
        <div className="menu-foot">
          <MusicPlayer compact />
        </div>
      </div>
      <div style={{ position: 'absolute', right: 32, bottom: 28, textAlign: 'right' }}>
        <div className="eyebrow">Selected</div>
        <div style={{ fontFamily: 'var(--display)', fontSize: 28, color: '#fff', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{bike?.name}</div>
        <div style={{ fontSize: 12, color: 'var(--muted)' }}>{bike?.inspired}</div>
      </div>
    </div>
  );
}

// ── Music player ─────────────────────────────────────────────────────────────
function MusicPlayer({ compact = false }: { compact?: boolean }) {
  const mt = useStore((s) => s.musicTrack);
  const [vol, setVol] = useState(save.settings.music);
  return (
    <div className={`player ${compact ? '' : 'panel'}`} style={compact ? { position: 'static', padding: 0 } : undefined}>
      <button className="btn icon" aria-label="Previous track" onClick={() => audio.prev()}>⏮</button>
      <button className="btn icon" aria-label={mt.playing ? 'Pause music' : 'Play music'} onClick={() => audio.toggleMusic()}>{mt.playing ? '⏸' : '▶'}</button>
      <button className="btn icon" aria-label="Next track" onClick={() => audio.next(true)}>⏭</button>
      <div className="info">
        <b>{mt.title || '—'}</b>
        <small>{mt.mood} · Original soundtrack</small>
      </div>
      {!compact && (
        <input
          aria-label="Music volume"
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={vol}
          onChange={(e) => {
            const v = +e.target.value;
            setVol(v);
            save.settings.music = v;
            persist();
            audio.applyVolumes();
          }}
        />
      )}
    </div>
  );
}

// ── Garage ───────────────────────────────────────────────────────────────────
function GarageUI({ game }: G) {
  const idx = useStore((s) => s.garageIndex);
  const mode = useStore((s) => s.garageMode);
  const bikes = game.availableBikes();
  const spec = bikes[idx] ?? bikes[0];
  const [, force] = useState(0);
  const custom = getCustom(spec, save.custom[spec.id]);
  const inChapter = game.chapter?.n === 1;

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (store.get().garageMode === 'walk' || (e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') game.focusBay(store.get().garageIndex + 1);
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') game.focusBay(store.get().garageIndex - 1);
      if (e.code === 'Escape') store.get().garageMode !== 'showroom' ? game.setGarageMode('showroom') : game.enterMenu();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [game]);

  const setC = (patch: Partial<typeof custom>) => {
    game.updateCustom(spec.id, patch);
    force((n) => n + 1);
  };

  return (
    <div className="screen fade-in">
      <div className="topbar">
        <div className="t">
          <small>{inChapter ? 'Chapter 1 · The First Ride' : 'My Garage · マイガレージ'}</small>
          {mode === 'customize' ? 'Customise' : mode === 'walk' ? 'Walk the garage' : 'The Collection'}
        </div>
        <div className="row" style={{ display: 'flex', gap: 8 }}>
          <button className="btn small" onClick={() => game.garageRadio()}>📻 Garage radio</button>
          <button className={`btn small`} onClick={() => game.setGarageMode(mode === 'walk' ? 'showroom' : 'walk')}>{mode === 'walk' ? 'Showroom view' : 'Walk around'}</button>
          <button className="btn small" onClick={() => game.enterMenu()}>Main menu</button>
        </div>
      </div>

      {mode === 'walk' && (
        <div className="walk-hint panel">
          <span className="kbd">W</span><span className="kbd">A</span><span className="kbd">S</span><span className="kbd">D</span> walk · drag to look · <span className="kbd">Shift</span> faster
        </div>
      )}

      {mode !== 'walk' && (
        <div className="garage-left">
          <div className="eyebrow">Bay {idx + 1} of {bikes.length}</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" aria-label="Previous bike" onClick={() => game.focusBay(idx - 1)}>◀</button>
            <button className="btn" aria-label="Next bike" onClick={() => game.focusBay(idx + 1)}>▶</button>
          </div>
          <button className={`btn ${mode === 'customize' ? 'primary' : ''}`} onClick={() => game.setGarageMode(mode === 'customize' ? 'showroom' : 'customize')}>
            {mode === 'customize' ? 'Done customising' : 'Customise this bike'}
          </button>
          <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.6 }}>Drag to orbit · scroll to zoom · ◀ ▶ to change bay</div>
        </div>
      )}

      {mode === 'showroom' && (
        <div className="spec-panel panel fade-in" key={spec.id}>
          <div className="eyebrow">{spec.family}</div>
          <h2>{spec.name}</h2>
          <div className="insp">{spec.inspired}</div>
          <p>{spec.description}</p>
          <div className="facts">
            <div><small>Engine</small><span>{spec.displacement}</span></div>
            <div><small>Weight</small><span>{spec.handling.weight} kg</span></div>
            <div><small>Top speed</small><span>{Math.round(spec.handling.top * 3.6)} km/h</span></div>
            <div><small>Plate</small><span>{custom.plate}</span></div>
          </div>
          {(['power', 'torque', 'comfort', 'handling', 'style'] as const).map((k) => (
            <div className="stat" key={k}>
              <span>{k}</span>
              <span className="bar"><i style={{ width: `${spec.stats[k] * 10}%` }} /></span>
              <b>{spec.stats[k]}</b>
            </div>
          ))}
          <div className="legal">Original design inspired by a family of American V-twin cruisers. Not an official or licensed Harley-Davidson model.</div>
        </div>
      )}

      {mode === 'customize' && (
        <div className="custom-panel panel fade-in">
          <div className="eyebrow">{spec.name}</div>
          <h3>Paint colour</h3>
          <div className="swatches">
            {PAINT_SWATCHES.map((s) => (
              <button key={s.color} className={`swatch ${custom.color === s.color ? 'on' : ''}`} style={{ background: s.color }} title={s.name} aria-label={s.name} onClick={() => setC({ color: s.color })} />
            ))}
          </div>
          <h3>Finish</h3>
          <Seg value={custom.finish} options={[['gloss', 'Gloss'], ['metallic', 'Metallic'], ['matte', 'Matte'], ['pearl', 'Pearl']]} onChange={(v) => setC({ finish: v as typeof custom.finish })} />
          <h3>Trim</h3>
          <Seg value={custom.trim} options={[['chrome', 'Chrome'], ['black', 'Black'], ['bronze', 'Bronze']]} onChange={(v) => setC({ trim: v as typeof custom.trim })} />
          <h3>Wheels</h3>
          <Seg value={custom.wheels} options={[['spoke', 'Laced'], ['cast', 'Cast'], ['blade', 'Blade'], ['disc', 'Disc']]} onChange={(v) => setC({ wheels: v as typeof custom.wheels })} />
          <h3>Headlight</h3>
          <Seg value={custom.headlight} options={[['classic', 'Classic'], ['led', 'LED ring'], ['quad', 'With spot lamps']]} onChange={(v) => setC({ headlight: v as typeof custom.headlight })} />
          <h3>Exhaust</h3>
          <Seg value={custom.exhaust} options={[['chrome', 'Chrome'], ['black', 'Black'], ['titanium', 'Titanium']]} onChange={(v) => setC({ exhaust: v as typeof custom.exhaust })} />
          {spec.bags !== 'none' && (
            <>
              <h3>Touring luggage</h3>
              <Seg value={custom.luggage ? 'on' : 'off'} options={[['on', 'Saddlebags on'], ['off', 'Stripped']]} onChange={(v) => setC({ luggage: v === 'on' })} />
            </>
          )}
          <h3>License plate</h3>
          <input
            className="plate-input"
            maxLength={8}
            defaultValue={custom.plate}
            aria-label="License plate text"
            onKeyDown={(e) => e.stopPropagation()}
            onBlur={(e) => setC({ plate: (e.target.value || 'DAD-49').toUpperCase() })}
          />
          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            <button className="btn small" onClick={() => setC({ ...spec.defaults })}>Reset to factory</button>
            <button className="btn small" onClick={() => setC({ plate: 'DAD-49' })}>DAD-49 plate</button>
          </div>
        </div>
      )}

      {mode !== 'walk' && (
        <div className="garage-cards">
          {bikes.map((b, i) => {
            const c = getCustom(b, save.custom[b.id]);
            return (
              <button key={b.id} className={`bike-card ${i === idx ? 'on' : ''} ${b.secret ? 'gold' : ''}`} onClick={() => game.focusBay(i)}>
                <div className="n">{b.name}</div>
                <div className="f">{b.family}</div>
                <div className="sw" style={{ background: c.color }} />
              </button>
            );
          })}
        </div>
      )}

      {mode !== 'walk' && (
        <div className="ride-cta">
          <button className="btn primary" onClick={() => game.rideFromGarage(inChapter ? 'chapter1' : 'world')}>
            Ride this bike <span style={{ opacity: 0.7, marginLeft: 6 }}>⏎</span>
          </button>
        </div>
      )}
    </div>
  );
}

function Seg({ value, options, onChange }: { value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div className="seg">
      {options.map(([v, l]) => (
        <button key={v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  );
}

// ── Explore ──────────────────────────────────────────────────────────────────
const WORLD_ART: Record<string, string> = {
  kyoto: 'linear-gradient(180deg, #f39a5a 0%, #b04a3a 45%, #23331f 75%, #111 100%)',
  tokyo: 'linear-gradient(180deg, #07071a 0%, #251046 40%, #e0367a 75%, #111 100%)',
  coast: 'linear-gradient(180deg, #ffb46a 0%, #e66a4a 35%, #1b5a73 70%, #0a2230 100%)',
  highway: 'linear-gradient(180deg, #9cc3e6 0%, #e8d7ad 55%, #a8643c 80%, #222 100%)',
};

function WorldSelect({ game }: G) {
  const [sel, setSel] = useState(save.lastWorld);
  const def = WORLDS.find((w) => w.id === sel) ?? WORLDS[0];
  const [time, setTime] = useState<TimeOfDay>(def.defaultTime);
  const [weather, setWeather] = useState<Weather>(def.defaultWeather);
  useEffect(() => {
    setTime(def.defaultTime);
    setWeather(def.defaultWeather);
  }, [sel]);
  return (
    <div className="select-wrap ia fade-in">
      <div className="topbar">
        <div className="t">
          <small>Free roam · 自由に走る</small>Explore the World
        </div>
        <button className="btn small" onClick={() => back()}>Back</button>
      </div>
      <div className="world-grid">
        {WORLDS.map((w) => {
          const found = save.collectibles.filter((k) => k.startsWith(w.id + ':')).length;
          return (
            <button key={w.id} className={`world-card ${sel === w.id ? 'on' : ''}`} onClick={() => setSel(w.id)} onDoubleClick={() => void game.loadWorld(w.id, { time, weather })}>
              <div className="art" style={{ background: WORLD_ART[w.id] }}>
                <span className="big">{w.nameJa}</span>
              </div>
              <div className="body">
                <h3>{w.name}</h3>
                <p>{w.blurb}</p>
                <p style={{ marginTop: 8, color: 'var(--amber2)', fontSize: 12 }}>Birthday presents found {found} / 7</p>
              </div>
            </button>
          );
        })}
      </div>
      <div className="opts">
        <div className="field">
          <label>Time of day</label>
          <Seg value={time} options={[['sunrise', 'Sunrise'], ['day', 'Day'], ['sunset', 'Sunset'], ['night', 'Night']]} onChange={(v) => setTime(v as TimeOfDay)} />
        </div>
        <div className="field">
          <label>Weather</label>
          <Seg value={weather} options={[['clear', 'Clear'], ['mist', 'Mist'], ['rain', 'Rain']]} onChange={(v) => setWeather(v as Weather)} />
        </div>
        <button className="btn primary" onClick={() => void game.loadWorld(sel, { time, weather })}>
          Ride {def.name}
        </button>
      </div>
      <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 14 }}>While riding: <span className="kbd">T</span> time of day · <span className="kbd">Y</span> weather · <span className="kbd">P</span> photo mode</p>
    </div>
  );
}

// ── Birthday Journey ─────────────────────────────────────────────────────────
function Journey({ game }: G) {
  const unlocked = save.chapter;
  return (
    <div className="select-wrap ia fade-in">
      <div className="topbar">
        <div className="t">
          <small>Story mode · バースデー・ジャーニー</small>Birthday Journey
        </div>
        <button className="btn small" onClick={() => back()}>Back</button>
      </div>
      <div className="journey-intro">
        <div className="eyebrow">The Road to 49</div>
        <h2>Happy 49th Birthday, Dad.</h2>
        <p>Your next adventure is waiting. Five chapters, from your own garage to a very special place by the sea.</p>
      </div>
      <div className="chapter-list">
        {CHAPTERS.map((c) => {
          const locked = c.n > unlocked;
          const done = c.n < unlocked;
          return (
            <div key={c.n} className={`chapter ${locked ? 'locked' : ''} ${done ? 'done' : ''}`}>
              <div className="num">{c.n}</div>
              <div>
                <h3>{c.title}</h3>
                <div className="jp">{c.titleJa} · {c.objective}</div>
              </div>
              <button className={`btn ${!locked && !done ? 'primary' : ''}`} disabled={locked} onClick={() => game.startChapter(c.n)}>
                {locked ? 'Locked' : done ? 'Replay' : 'Start'}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Settings ─────────────────────────────────────────────────────────────────
function Settings({ game }: G) {
  const [s, setS] = useState({ ...save.settings });
  const [confirm, setConfirm] = useState(false);
  const upd = (patch: Partial<typeof s>) => {
    const n = { ...s, ...patch };
    setS(n);
    Object.assign(save.settings, n);
    persist();
    audio.applyVolumes();
  };
  const vol = (k: 'master' | 'music' | 'engine' | 'voice', label: string) => (
    <div className="field">
      <label>{label}</label>
      <input type="range" min={0} max={1} step={0.01} value={s[k]} onChange={(e) => upd({ [k]: +e.target.value } as Partial<typeof s>)} aria-label={label} />
    </div>
  );
  return (
    <div className="select-wrap ia fade-in">
      <div className="topbar">
        <div className="t">
          <small>設定</small>Settings
        </div>
        <button className="btn small" onClick={() => back()}>Back</button>
      </div>
      <div className="settings-grid">
        <div className="field">
          <label>Graphics quality</label>
          <Seg value={s.quality} options={[['low', 'Low'], ['medium', 'Medium'], ['high', 'High']]} onChange={(v) => { upd({ quality: v as Quality }); game.applyQuality(); }} />
          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>
            {s.quality === 'low' ? 'Reduced resolution, minimal shadows, short draw distance, no post effects.' : s.quality === 'medium' ? 'Balanced resolution, soft shadows, moderate draw distance.' : 'Higher resolution, sharper shadows, long draw distance, soft glow.'} Scenery density applies to the next world you load.
          </div>
        </div>
        <div className="field">
          <label>Subtitles</label>
          <Seg value={s.subtitles} options={[['both', '日本語 + English'], ['ja', '日本語'], ['en', 'English']]} onChange={(v) => upd({ subtitles: v as SubLang })} />
        </div>
        {vol('master', 'Master volume')}
        {vol('music', 'Music volume')}
        {vol('engine', 'Engine & effects volume')}
        {vol('voice', 'Voice volume')}
        <div className="field">
          <label>Music</label>
          <Seg value={s.musicOn ? 'on' : 'off'} options={[['on', 'On'], ['off', 'Off']]} onChange={(v) => { audio.toggleMusic(v === 'on'); setS({ ...save.settings }); }} />
        </div>
        <div className="field">
          <label>Automatic performance</label>
          <Seg value={s.autoQuality ? 'on' : 'off'} options={[['on', 'On'], ['off', 'Off']]} onChange={(v) => { upd({ autoQuality: v === 'on' }); if (v === 'off') game.applyQuality(); }} />
          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>Lowers the render resolution when frames take too long, raises it again when there is headroom.</div>
        </div>
        <div className="field">
          <label>FPS counter</label>
          <Seg value={s.showFps ? 'on' : 'off'} options={[['on', 'Show'], ['off', 'Hide']]} onChange={(v) => upd({ showFps: v === 'on' })} />
        </div>
        <div className="field">
          <label>Riding camera</label>
          <Seg value={s.camera} options={[['standard', 'Third person'], ['close', 'Close'], ['cinematic', 'Cinematic'], ['first', 'First person']]} onChange={(v) => upd({ camera: v as typeof s.camera })} />
        </div>
        <div className="field">
          <label>Camera distance</label>
          <input type="range" min={0.7} max={1.5} step={0.05} value={s.cameraDistance} onChange={(e) => upd({ cameraDistance: +e.target.value })} aria-label="Camera distance" />
        </div>
        <div className="field">
          <label>Camera shake</label>
          <Seg value={s.cameraShake ? 'on' : 'off'} options={[['on', 'On'], ['off', 'Off']]} onChange={(v) => upd({ cameraShake: v === 'on' })} />
        </div>
        <div className="field" style={{ gridColumn: '1 / -1' }}>
          <label>Controls</label>
          <ControlsList />
        </div>
        <div className="field">
          <label>Progress</label>
          {!confirm ? (
            <button className="btn small" onClick={() => setConfirm(true)}>Reset progress…</button>
          ) : (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span style={{ fontSize: 13 }}>Erase chapters, tokens and achievements on this device?</span>
              <button className="btn small" onClick={() => { resetProgress(); setConfirm(false); }}>Erase</button>
              <button className="btn small" onClick={() => setConfirm(false)}>Keep</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ControlsList() {
  const rows: [string, string][] = [
    ['W / ↑', 'Throttle'],
    ['S / ↓', 'Brake (hold at a stop to roll back)'],
    ['A D / ← →', 'Steer'],
    ['Space', 'Parking brake'],
    ['E', 'Start / stop engine'],
    ['C', 'Change camera (third person · close · cinematic · first person)'],
    ['Wheel', 'Camera distance'],
    ['H', 'Headlights'],
    ['F', 'Horn'],
    ['Z / X', 'Left / right indicator'],
    ['M / N', 'Music on-off / next track'],
    ['T / Y', 'Time of day / weather (free roam)'],
    ['P', 'Photo mode'],
    ['V', 'Say the catchphrase'],
    ['Esc', 'Pause'],
  ];
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '2px 30px', fontSize: 14 }}>
      {rows.map(([k, v]) => (
        <div key={k}>
          <span className="kbd">{k}</span>
          {v}
        </div>
      ))}
      <div style={{ gridColumn: '1 / -1', color: 'var(--muted)', fontSize: 12, marginTop: 6 }}>Gamepad: RT throttle · LT brake · left stick steer · A engine · B horn · X camera · Y headlights · Start pause</div>
    </div>
  );
}

// ── Credits ─────────────────────────────────────────────────────────────────
function Credits() {
  return (
    <div className="select-wrap ia fade-in">
      <div className="topbar">
        <div className="t">
          <small>クレジット</small>Credits
        </div>
        <button className="btn small" onClick={() => back()}>Back</button>
      </div>
      <div className="credits">
        <h2>Made for Dad</h2>
        <p>Created by <b>Kenta</b> for his father's 49th birthday — December 7, 2026. From Obaku to Tokyo to the open road.</p>
        <h3>Motorcycles</h3>
        <p>Every motorcycle is an original 3D design built in code, inspired by classic American V-twin touring and cruiser families. They are not official, licensed or endorsed Harley-Davidson models, and no trademarks or logos are used.</p>
        <h3>Music</h3>
        <p>Original instrumental soundtrack generated for this game with ElevenLabs Music: “Endless Roads”, “Potato Potato Boogie”, “Obaku Dusk”, “Neon Expressway”, “Coastline 49”, “Redline Highway” and “Sabai Sunset”.</p>
        <h3>Japanese voices</h3>
        <p>Navigator, Kyoto road guide, Miyako Road Radio DJ and narrator voiced with ElevenLabs. Chapter title cards voiced with Higgsfield. All voices are characters — no real person is imitated.</p>
        <h3>Engine &amp; effects</h3>
        <p>The V-twin engine, horn and indicators are synthesised live with the Web Audio API.</p>
        <h3>Technology</h3>
        <p>Three.js, React, TypeScript and Vite.</p>
        <h3>Achievements</h3>
        <div className="ach-grid">
          {ACHIEVEMENTS.map((a) => (
            <div key={a.id} className={`ach ${save.achievements.includes(a.id) ? '' : 'off'}`}>
              <b>{a.title}</b>
              {a.desc}
            </div>
          ))}
        </div>
        <p style={{ marginTop: 20 }}>Birthday presents found: {save.collectibles.length} / {TOTAL_TOKENS} · Odometer: {save.odometerKm.toFixed(1)} km</p>
        <p style={{ marginTop: 30, fontFamily: 'var(--display)', fontSize: 28, color: 'var(--amber2)' }}>{CATCHPHRASE}</p>
      </div>
    </div>
  );
}

// ── Loading ──────────────────────────────────────────────────────────────────
const TIPS = [
  'Hold S at a standstill to roll the bike backwards.',
  'Press C to switch between chase, cinematic and rider cameras.',
  'Wrapped birthday presents are hidden on every road. Find all 28 for a surprise.',
  'Scroll the mouse wheel while riding to move the camera closer or further away.',
  'Press P for photo mode. Drag to frame the shot.',
  'The garage radio has a sponsor. Have a listen.',
  'Japan drives on the left — so does traffic here.',
];
function Loading() {
  const text = useStore((s) => s.loadingText);
  const p = useStore((s) => s.loadingProgress);
  const [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]);
  return (
    <div className="screen loading">
      <div className="eyebrow">Loading</div>
      <div className="w">{text}</div>
      <div className="bar"><i style={{ width: `${Math.round(p * 100)}%` }} /></div>
      <div className="tip">{tip}</div>
    </div>
  );
}

// ── HUD ──────────────────────────────────────────────────────────────────────
function Hud({ game }: G) {
  const hud = useStore((s) => s.hud);
  const mission = useStore((s) => s.mission);
  const hint = useStore((s) => s.hint);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.code === 'Slash' || e.code === 'F1') {
        e.preventDefault();
        setHelp((h) => !h);
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const maxKmh = 200;
  const frac = Math.min(1, hud.speed / maxKmh);
  const start = 135;
  const sweep = 270;
  const arc = (r: number, a0: number, a1: number) => {
    const p = (a: number) => [125 + r * Math.cos((a * Math.PI) / 180), 125 + r * Math.sin((a * Math.PI) / 180)];
    const [x0, y0] = p(a0);
    const [x1, y1] = p(a1);
    return `M ${x0} ${y0} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`;
  };
  const rpmFrac = Math.min(1, hud.rpm / 5600);
  return (
    <div className="hud">
      {mission && (
        <div className="mission panel">
          <div className="c">{mission.chapterTitle}</div>
          <div className="o">{mission.objective}</div>
          {mission.progress && <div className="p">{mission.progress}</div>}
        </div>
      )}
      <div className="worldname">{hud.worldName}</div>
      <MusicPlayer />
      {hint && <div className="hint panel">{hint}</div>}
      {help && (
        <div className="controls-help panel">
          <ControlsList />
        </div>
      )}
      <Minimap game={game} />
      <div className="camlabel">{hud.camera} · <span className="kbd">C</span> <span className="kbd">?</span> help</div>
      <div className="indicators">
        <span className={hud.indicator === -1 && hud.indicatorBlink ? 'on' : ''}>◀</span>
        <span className={hud.indicator === 1 && hud.indicatorBlink ? 'on' : ''}>▶</span>
      </div>
      <div className="odo">
        TRIP <b>{hud.trip.toFixed(1)}</b> km
        <br />
        ODO <b>{hud.odometer.toFixed(1)}</b> km
      </div>
      <div className="hud-icons">
        <div className={`hud-icon green ${hud.engineOn ? 'on' : ''}`} title="Engine (E)">E</div>
        <div className={`hud-icon ${hud.headlights ? 'on' : ''}`} title="Headlights (H)">☼</div>
        <div className={`hud-icon red ${hud.parking ? 'on' : ''}`} title="Parking brake (Space)">P</div>
      </div>
      <div className="speedo">
        <svg viewBox="0 0 250 250">
          <defs>
            <linearGradient id="g1" x1="0" x2="1">
              <stop offset="0" stopColor="#c9842a" />
              <stop offset="1" stopColor="#ffc46b" />
            </linearGradient>
          </defs>
          <circle cx="125" cy="125" r="118" fill="rgba(6,6,7,0.72)" stroke="rgba(255,255,255,0.1)" />
          <path d={arc(104, start, start + sweep)} stroke="rgba(255,255,255,0.08)" strokeWidth="9" fill="none" strokeLinecap="round" />
          {frac > 0.002 && <path d={arc(104, start, start + sweep * frac)} stroke="url(#g1)" strokeWidth="9" fill="none" strokeLinecap="round" />}
          <path d={arc(88, start, start + sweep)} stroke="rgba(255,255,255,0.06)" strokeWidth="3" fill="none" />
          {rpmFrac > 0.002 && <path d={arc(88, start, start + sweep * rpmFrac)} stroke={rpmFrac > 0.85 ? '#ff5a4a' : '#8fd3ff'} strokeWidth="3" fill="none" />}
          {Array.from({ length: 11 }, (_, i) => {
            const a = ((start + (sweep * i) / 10) * Math.PI) / 180;
            return (
              <g key={i}>
                <line x1={125 + 114 * Math.cos(a)} y1={125 + 114 * Math.sin(a)} x2={125 + 121 * Math.cos(a)} y2={125 + 121 * Math.sin(a)} stroke="#cfd2d6" strokeWidth="2" />
                <text x={125 + 72 * Math.cos(a)} y={129 + 72 * Math.sin(a)} fill="#7d8086" fontSize="11" textAnchor="middle" fontFamily="Barlow Condensed">{i * 20}</text>
              </g>
            );
          })}
        </svg>
        <div className="val">{hud.speed}</div>
        <div className="unit">KM/H</div>
        <div className="gear">{hud.gear}</div>
      </div>
    </div>
  );
}

function Minimap({ game }: G) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (now - last < 50) return; // 20 Hz is plenty for a mini-map
      last = now;
      const c = ref.current;
      const d = game.minimap();
      if (!c) return;
      const ctx = c.getContext('2d')!;
      ctx.clearRect(0, 0, 190, 190);
      if (!d) return;
      const [bx, by] = d.bike;
      ctx.save();
      ctx.translate(95, 95);
      ctx.rotate(d.heading + Math.PI);
      ctx.scale(2.2, 2.2);
      ctx.translate(-bx, -by);
      ctx.strokeStyle = 'rgba(220,220,225,0.85)';
      ctx.lineWidth = 2.2;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      d.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = '#e0b240';
      d.tokens.forEach(([x, y]) => {
        ctx.beginPath();
        ctx.arc(x, y, 1.6, 0, Math.PI * 2);
        ctx.fill();
      });
      if (d.next) {
        ctx.fillStyle = '#5fe06e';
        ctx.beginPath();
        ctx.arc(d.next[0], d.next[1], 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      ctx.fillStyle = '#ffc46b';
      ctx.beginPath();
      ctx.moveTo(95, 86);
      ctx.lineTo(101, 101);
      ctx.lineTo(95, 97);
      ctx.lineTo(89, 101);
      ctx.closePath();
      ctx.fill();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [game]);
  return <canvas className="minimap" ref={ref} width={190} height={190} aria-label="Mini-map" />;
}

// ── Pause ────────────────────────────────────────────────────────────────────
function Pause({ game }: G) {
  const [view, setView] = useState<'main' | 'controls'>('main');
  return (
    <div className="modal-wrap">
      <div className="modal panel fade-in">
        <div className="eyebrow">Paused · 一時停止</div>
        <h2>Take a breather</h2>
        {view === 'main' ? (
          <>
            <div className="row">
              <button className="btn primary" onClick={() => game.resume()}>Resume</button>
              <button className="btn" onClick={() => setView('controls')}>Controls</button>
              <button className="btn" onClick={() => { game.resume(); game.enterPhoto(); }}>Photo mode</button>
            </div>
            {!game.chapter && game.env && (
              <div className="row">
                <button className="btn small" onClick={() => game.cycleTime()}>Time: {game.env.time}</button>
                <button className="btn small" onClick={() => game.cycleWeather()}>Weather: {game.env.weather}</button>
              </div>
            )}
            <div style={{ marginTop: 16 }}>
              <MusicPlayer compact />
            </div>
            <div className="row" style={{ marginTop: 20 }}>
              <button className="btn small" onClick={() => game.enterGarage()}>Return to garage</button>
              <button className="btn small" onClick={() => game.enterMenu()}>Main menu</button>
            </div>
          </>
        ) : (
          <>
            <ControlsList />
            <div className="row">
              <button className="btn small" onClick={() => setView('main')}>Back</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function ChapterClear({ game }: G) {
  const n = game.chapter?.n ?? 0;
  const next = CHAPTERS.find((c) => c.n === n + 1);
  return (
    <div className="modal-wrap">
      <div className="modal panel fade-in">
        <div className="eyebrow">Chapter {n} complete · クリア</div>
        <h2>{game.chapter?.title}</h2>
        {next ? <p>Next: Chapter {next.n} — {next.title} ({next.titleJa})</p> : null}
        <div className="row">
          <button className="btn primary" onClick={() => game.continueJourney()}>{next ? `Continue to Chapter ${next.n}` : 'Finish'}</button>
          <button className="btn" onClick={() => game.enterMenu()}>Main menu</button>
        </div>
      </div>
    </div>
  );
}

// ── Photo mode ───────────────────────────────────────────────────────────────
function PhotoBar({ game }: G) {
  const filter = useStore((s) => s.photoFilter);
  const [fov, setFov] = useState(60);
  return (
    <div className="photo-bar panel">
      <label>Filter</label>
      <Seg value={filter} options={[['none', 'Natural'], ['warm', 'Warm'], ['cinematic', 'Cinematic'], ['bw', 'B&W'], ['vintage', 'Vintage']]} onChange={(v) => game.setFilter(v)} />
      <label>Lens</label>
      <input type="range" min={24} max={90} value={fov} aria-label="Field of view" onChange={(e) => { setFov(+e.target.value); game.setPhotoFov(+e.target.value); }} />
      <button className="btn primary" onClick={() => game.capturePhoto()}>📷 Capture</button>
      <button className="btn" onClick={() => { game.setPhotoFov(60); game.exitPhoto(); }}>Exit</button>
      <span style={{ fontSize: 12, color: 'var(--muted)' }}>Drag to orbit · scroll to zoom</span>
    </div>
  );
}

// ── Finale ───────────────────────────────────────────────────────────────────
function Finale({ game }: G) {
  const stage = useStore((s) => s.finaleStage);
  return (
    <div className="finale">
      <div className="inner">
        {stage >= 1 && <h1 className="fade-in">{FINAL_MESSAGE[0]}</h1>}
        {stage >= 2 && FINAL_MESSAGE.slice(1).map((l, i) => (
          <p key={i} style={{ animationDelay: `${i * 4}s` }}>{l}</p>
        ))}
        {stage >= 3 && <div className="sign">{FINAL_SIGN}</div>}
        {stage >= 4 && <div className="catch">{CATCHPHRASE}</div>}
        {stage >= 5 && (
          <div className="reward ia">
            <b>Reward unlocked: The 49 Special</b>
            <span style={{ fontSize: 14, color: '#e8dcc4' }}>A one-of-one golden tourer is waiting in your garage.</span>
            <div className="row" style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button className="btn primary" onClick={() => game.finishFinale('garage')}>See it in the garage</button>
              <button className="btn" onClick={() => game.finishFinale('ride')}>Keep riding</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Overlays ─────────────────────────────────────────────────────────────────
function FpsMeter() {
  const fps = useStore((s) => s.fps);
  const res = useStore((s) => s.resScale);
  const [on, setOn] = useState(save.settings.showFps);
  useEffect(() => {
    const id = setInterval(() => setOn(save.settings.showFps), 500);
    return () => clearInterval(id);
  }, []);
  if (!on || !fps) return null;
  return (
    <div className={`fps ${fps < 30 ? 'bad' : fps < 50 ? 'warn' : ''}`}>
      {fps} FPS · {Math.round(res * 100)}% res
    </div>
  );
}

function Subtitles() {
  const sub = useStore((s) => s.subtitle);
  if (!sub) return null;
  const mode = save.settings.subtitles;
  return (
    <div className="subs fade-in" key={sub.key}>
      {sub.speaker && <div className="who">{sub.speaker}</div>}
      {mode !== 'en' && <div className="ja">{sub.ja}</div>}
      {mode !== 'ja' && <div className="en">{sub.en}</div>}
    </div>
  );
}

function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.key} className={`toast panel ${t.kind}`}>
          <b>{t.title}</b>
          <span>{t.body}</span>
        </div>
      ))}
    </div>
  );
}

function ChapterCard() {
  const card = useStore((s) => s.chapterCard);
  if (!card) return null;
  return (
    <div className="card-overlay">
      <div className="ja">{card.ja}</div>
      <div className="en">{card.en}</div>
    </div>
  );
}

void TRACKS;
