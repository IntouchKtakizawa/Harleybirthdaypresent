// Garage: bike carousel, showroom specs, customisation and upgrades.
import { useEffect } from 'react';
import { store, useStore } from '../store';
import { audio } from '../../game/audio/AudioManager';
import { save, type BikeCustom } from '../../game/save';
import { PAINT_SWATCHES } from '../../game/bikes/catalog';
import { getCustom } from '../../game/bikes/BikeModel';
import type { BikeSpec } from '../../game/bikes/catalog';
import { unlockedPaints } from '../../game/systems/Progress';
import { Bar, CashChip, Seg, Toggle, UpgradeList, type G } from '../components';
import { useBack } from '../nav';
import { useRev, yen } from '../util';

type Tab = 'showroom' | 'customize' | 'upgrade';
const TABS: [Tab, string][] = [
  ['showroom', 'Showroom'],
  ['customize', 'Customise'],
  ['upgrade', 'Upgrades'],
];

export function Garage({ game }: G) {
  useRev();
  const idx = useStore((s) => s.garageIndex);
  const mode = useStore((s) => s.garageMode);
  const tab: Tab = mode === 'customize' || mode === 'upgrade' ? mode : 'showroom';
  const bikes = game.availableBikes();
  const spec = bikes[idx] ?? bikes[0];
  const info = game.bikeInfo(spec.id);
  const back = () => game.enterMenu();
  useBack(back);

  // Q/E or A/D flip through the bays (keyboard extra; D-pad uses the carousel).
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (store.get().screen !== 'garage' || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && t.tagName === 'INPUT') return;
      const i = store.get().garageIndex;
      if (e.code === 'KeyE' || e.code === 'KeyD') game.focusBay(i + 1);
      if (e.code === 'KeyQ' || e.code === 'KeyA') game.focusBay(i - 1);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [game]);

  // keep the selected card visible when the bay changes from the keyboard
  useEffect(() => {
    document.querySelector('.bike-card.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [idx]);

  const ride = () => {
    audio.click();
    game.focusBay(idx, false, true);
    store.set({ screen: 'maps' });
  };

  return (
    <div className="screen garage" data-nav-root>
      <header className="garage-top ia">
        <div className="head-left">
          <button type="button" className="btn ghost back" onClick={back}>
            ← Menu
          </button>
          <div>
            <div className="eyebrow">ガレージ · Garage</div>
            <h1 className="screen-title">{spec.name}</h1>
          </div>
        </div>
        <div className="head-right">
          <CashChip value={save.cash} />
          {info.owned ? (
            <button type="button" className="btn accent big" onClick={ride}>
              Ride →
            </button>
          ) : (
            <button type="button" className="btn accent big" disabled={save.cash < info.price} onClick={() => game.buyBike(spec.id)}>
              Buy {yen(info.price)}
            </button>
          )}
        </div>
      </header>

      <section className="garage-panel panel ia" key={spec.id}>
        <div className="tabs" role="tablist">
          {TABS.map(([t, l]) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className={`tab ${tab === t ? 'on' : ''}`}
              data-autofocus={tab === t ? '' : undefined}
              onClick={() => {
                audio.click();
                game.setGarageMode(t);
              }}
            >
              {l}
            </button>
          ))}
        </div>
        <div className="garage-scroll">
          {tab === 'showroom' && <Showroom spec={spec} owned={info.owned} price={info.price} game={game} />}
          {tab !== 'showroom' && !info.owned && (
            <div className="locked-note">
              <p>Buy the {spec.name} to customise and upgrade it.</p>
              <button type="button" className="btn accent" disabled={save.cash < info.price} onClick={() => game.buyBike(spec.id)}>
                Buy for {yen(info.price)}
              </button>
            </div>
          )}
          {tab === 'customize' && info.owned && <Customise spec={spec} game={game} />}
          {tab === 'upgrade' && info.owned && <UpgradeList game={game} bikeId={spec.id} />}
        </div>
      </section>

      <nav className="carousel ia" aria-label="Bikes">
        <button type="button" className="car-arrow" aria-label="Previous bike" onClick={() => game.focusBay(idx - 1)}>
          ‹
        </button>
        <div className="car-track">
          {bikes.map((b, i) => {
            const c = getCustom(b, save.custom[b.id]);
            const owned = save.owned.includes(b.id);
            const riding = save.selectedBike === b.id;
            return (
              <button key={b.id} type="button" className={`bike-card ${i === idx ? 'on' : ''} ${b.secret ? 'special' : ''}`} onClick={() => game.focusBay(i)}>
                <span className="bc-sw" style={{ background: c.color }} />
                <span className="bc-name">{b.name}</span>
                <span className="bc-meta">{riding ? 'Riding' : owned ? 'Owned' : yen(game.bikeInfo(b.id).price)}</span>
              </button>
            );
          })}
        </div>
        <button type="button" className="car-arrow" aria-label="Next bike" onClick={() => game.focusBay(idx + 1)}>
          ›
        </button>
      </nav>
      <div className="garage-help">Drag to orbit · scroll to zoom · Q / E change bike</div>
    </div>
  );
}

function Showroom({ spec, owned, price, game }: G & { spec: BikeSpec; owned: boolean; price: number }) {
  const short = save.cash < price;
  return (
    <div className="showroom">
      <div className="eyebrow">{spec.family}</div>
      <div className="sr-insp">{spec.inspired}</div>
      <p className="sr-tag">{spec.tagline}</p>
      <p className="sr-desc">{spec.description}</p>
      <div className="facts">
        <div>
          <small>Engine</small>
          <span>{spec.displacement}</span>
        </div>
        <div>
          <small>Weight</small>
          <span>{spec.handling.weight} kg</span>
        </div>
        <div>
          <small>Top speed</small>
          <span>{Math.round(spec.handling.top * 3.6)} km/h</span>
        </div>
        <div>
          <small>Status</small>
          <span>{owned ? (save.selectedBike === spec.id ? 'Riding' : 'Owned') : yen(price)}</span>
        </div>
      </div>
      {(['power', 'torque', 'comfort', 'handling', 'style'] as const).map((k) => (
        <div className="stat" key={k}>
          <span>{k}</span>
          <Bar value={spec.stats[k] / 10} />
          <b>{spec.stats[k]}</b>
        </div>
      ))}
      {!owned && (
        <div className="buy-row">
          <button type="button" className="btn accent" disabled={short} onClick={() => game.buyBike(spec.id)}>
            Buy for {yen(price)}
          </button>
          {short && <span className="muted">You need {yen(price - save.cash)} more.</span>}
        </div>
      )}
      <p className="legal">Original design inspired by classic American V-twin cruisers. Not a licensed or affiliated model of any manufacturer.</p>
    </div>
  );
}

function Customise({ spec, game }: G & { spec: BikeSpec }) {
  const c = getCustom(spec, save.custom[spec.id]);
  const set = (patch: Partial<BikeCustom>) => game.updateCustom(spec.id, patch);
  const paints = [...PAINT_SWATCHES.map((p) => ({ name: p.name, color: p.color, reward: false })), ...unlockedPaints().map((p) => ({ name: p.paintName, color: p.paint, reward: true }))];
  return (
    <div className="customise">
      <h3>Paint</h3>
      <div className="swatches">
        {paints.map((p) => (
          <button
            key={p.color + p.name}
            type="button"
            className={`swatch ${c.color.toLowerCase() === p.color.toLowerCase() ? 'on' : ''} ${p.reward ? 'reward' : ''}`}
            style={{ background: p.color }}
            title={p.reward ? `${p.name} (map reward)` : p.name}
            aria-label={p.name}
            onClick={() => {
              audio.click();
              set({ color: p.color });
            }}
          />
        ))}
      </div>
      <div className="swatch-name">{paints.find((p) => p.color.toLowerCase() === c.color.toLowerCase())?.name ?? 'Custom colour'}</div>
      <h3>Finish</h3>
      <Seg value={c.finish} options={[['gloss', 'Gloss'], ['metallic', 'Metallic'], ['matte', 'Matte'], ['pearl', 'Pearl']]} onChange={(v) => set({ finish: v })} />
      <h3>Trim</h3>
      <Seg value={c.trim} options={[['chrome', 'Chrome'], ['black', 'Black'], ['bronze', 'Bronze']]} onChange={(v) => set({ trim: v })} />
      <h3>Wheels</h3>
      <Seg value={c.wheels} options={[['spoke', 'Laced'], ['cast', 'Cast'], ['blade', 'Blade'], ['disc', 'Disc']]} onChange={(v) => set({ wheels: v })} />
      <h3>Headlight</h3>
      <Seg value={c.headlight} options={[['classic', 'Classic'], ['led', 'LED ring'], ['quad', 'Spot lamps']]} onChange={(v) => set({ headlight: v })} />
      <h3>Exhaust</h3>
      <Seg value={c.exhaust} options={[['chrome', 'Chrome'], ['black', 'Black'], ['titanium', 'Titanium']]} onChange={(v) => set({ exhaust: v })} />
      {spec.bags !== 'none' && (
        <>
          <h3>Luggage</h3>
          <Toggle value={c.luggage} on="Saddlebags" off="Stripped" onChange={(v) => set({ luggage: v })} />
        </>
      )}
      <h3>Licence plate</h3>
      <input
        key={spec.id + c.plate}
        className="plate-input"
        type="text"
        maxLength={8}
        defaultValue={c.plate}
        aria-label="Licence plate text"
        spellCheck={false}
        onBlur={(e) => {
          const v = e.target.value.trim().toUpperCase() || spec.defaults.plate;
          e.target.value = v;
          if (v !== c.plate) set({ plate: v });
        }}
      />
      <div className="row">
        <button type="button" className="btn small" onClick={() => set({ ...spec.defaults })}>
          Reset to factory
        </button>
      </div>
    </div>
  );
}
