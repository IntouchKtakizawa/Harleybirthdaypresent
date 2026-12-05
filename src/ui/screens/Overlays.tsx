// In-world overlays: workshop / café shop, NPC dialog, photo mode.
import { useState } from 'react';
import { SNACKS } from '../../game/Game';
import { useStore } from '../store';
import { save } from '../../game/save';
import { fuelPrice, repairPrice } from '../../game/systems/Upgrades';
import { CashChip, KeyCap, Seg, Slider, UpgradeList, type G } from '../components';
import { Icon } from '../icons';
import { useBack } from '../nav';
import { useRev, yen } from '../util';

// ── Shop ─────────────────────────────────────────────────────────────────────
export function Shop({ game }: G) {
  useRev();
  useStore((s) => s.hud.cash);
  const shop = useStore((s) => s.shop);
  const close = () => game.closeOverlay();
  useBack(close);
  const kind = shop?.kind ?? 'cafe';
  const info = game.bikeInfo();
  const eyebrow = kind === 'workshop' ? '整備工場 · Workshop' : kind === 'cafe' ? 'カフェ · Café' : kind === 'fuel' ? 'ガソリン · Fuel' : '自販機 · Vending';
  return (
    <div className="modal-wrap ia" data-nav-root>
      <div className={`modal panel shop pop ${kind}`} role="dialog" aria-modal="true" aria-label={shop?.title ?? 'Shop'}>
        <div className="pause-head">
          <div>
            <div className="eyebrow">{eyebrow}</div>
            <h2>{shop?.title ?? 'Shop'}</h2>
          </div>
          <div className="pause-stats">
            <CashChip value={save.cash} />
            <button type="button" className="btn" onClick={close}>
              Close
            </button>
          </div>
        </div>

        {kind === 'workshop' && (
          <div className="shop-body">
            <div className="shop-bike">
              <Icon name="bike" size={22} />
              <span>
                <b>{info.spec.name}</b>
                <small>
                  Damage {Math.round(info.damage * 100)}%{info.damage > 0.001 ? ` · repair ${yen(repairPrice(info.damage))}` : ' · in good shape'}
                </small>
              </span>
            </div>
            <div className="shop-scroll">
              <UpgradeList game={game} bikeId={info.spec.id} />
            </div>
            <p className="shop-note">
              <Icon name="fuel" size={14} /> Fuel {Math.round(info.fuel * 100)}% — fill up at the pumps outside
              {info.fuel < 0.99 ? ` (a full tank costs ${yen(fuelPrice(info.fuel))} right now)` : ''}.
            </p>
          </div>
        )}

        {kind === 'cafe' && (
          <div className="shop-body">
            <ul className="snacks">
              {SNACKS.map((s, i) => (
                <li key={s.id}>
                  <span>
                    <b>{s.name}</b>
                    <small>{s.desc}</small>
                  </span>
                  <button type="button" className="btn small accent" data-autofocus={i === 0 ? '' : undefined} disabled={save.cash < s.price} onClick={() => game.buySnack(s.id)}>
                    {yen(s.price)}
                  </button>
                </li>
              ))}
            </ul>
            <p className="shop-note">
              <Icon name="delivery" size={14} /> Deliveries: talk to the counter to collect parcels.
            </p>
          </div>
        )}

        {(kind === 'vending' || kind === 'fuel') && (
          <div className="shop-body">
            <p className="shop-note">{kind === 'fuel' ? `Fuel ${Math.round(info.fuel * 100)}% · a full tank costs ${yen(fuelPrice(info.fuel))}.` : 'Pick a drink and enjoy the view.'}</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Dialog ───────────────────────────────────────────────────────────────────
export function Dialog({ game }: G) {
  const d = useStore((s) => s.dialog);
  useBack(() => game.closeOverlay());
  if (!d) return null;
  const last = d.index + 1 >= d.lines.length;
  return (
    <div className="dialog-wrap ia" data-nav-root>
      <div className="dialog panel pop" role="dialog" aria-live="polite">
        <div className="dlg-name">{d.name}</div>
        <p className="dlg-line" key={d.index}>
          {d.lines[d.index]}
        </p>
        <div className="dlg-foot">
          <span className="dlg-count">
            {d.index + 1} / {d.lines.length}
          </span>
          <button type="button" className="btn accent" data-autofocus onClick={() => game.advanceDialog()}>
            {last ? 'Close' : 'Next'} <KeyCap k="F" />
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Photo mode ───────────────────────────────────────────────────────────────
type Filter = 'none' | 'warm' | 'bw' | 'cinematic' | 'vintage';
export function PhotoBar({ game }: G) {
  const filter = useStore((s) => s.photoFilter) as Filter;
  const [fov, setFov] = useState(60);
  const exit = () => {
    game.setPhotoFov(60);
    game.exitPhoto();
  };
  useBack(exit);
  return (
    <div className="photo-wrap" data-nav-root>
      <div className="photo-bar panel ia">
        <div className="pb-group">
          <span className="pb-label">Filter</span>
          <Seg<Filter>
            value={filter}
            options={[
              ['none', 'Natural'],
              ['warm', 'Warm'],
              ['bw', 'B&W'],
              ['cinematic', 'Cinematic'],
              ['vintage', 'Vintage'],
            ]}
            onChange={(v) => game.setFilter(v)}
          />
        </div>
        <div className="pb-group lens">
          <span className="pb-label">Lens</span>
          <Slider
            label="Field of view"
            value={fov}
            min={24}
            max={90}
            step={2}
            format={(v) => `${v}°`}
            onChange={(v) => {
              setFov(v);
              game.setPhotoFov(v);
            }}
          />
        </div>
        <button type="button" className="btn accent big" data-autofocus onClick={() => game.capturePhoto()}>
          Capture
        </button>
        <button type="button" className="btn" onClick={exit}>
          Exit <span className="muted">P</span>
        </button>
      </div>
      <div className="photo-tip">Drag to orbit · scroll to zoom · photo challenges complete when you capture at the right spot</div>
    </div>
  );
}
