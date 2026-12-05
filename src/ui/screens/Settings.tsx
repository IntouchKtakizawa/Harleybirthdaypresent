// Settings: graphics, handling, camera, audio, gameplay.
import { useState, type ReactNode } from 'react';
import { store, type Screen } from '../store';
import { audio } from '../../game/audio/AudioManager';
import { save, type CamPref, type Gearbox, type HandlingPreset, type Quality, type SubLang } from '../../game/save';
import { ScreenHeader, Seg, Slider, Toggle, type G } from '../components';
import { useBack } from '../nav';
import { setSetting, useRev } from '../util';

type Section = 'graphics' | 'handling' | 'camera' | 'audio' | 'gameplay';
const SECTIONS: [Section, string, string][] = [
  ['graphics', 'Graphics', 'Quality and performance'],
  ['handling', 'Handling', 'How the bike rides'],
  ['camera', 'Camera', 'Riding and walking views'],
  ['audio', 'Audio', 'Volumes and music'],
  ['gameplay', 'Gameplay', 'Markers, tracker, subtitles'],
];

const QUALITY_INFO: Record<Quality, string> = {
  low: 'Lower resolution, small shadows, short draw distance. For older laptops.',
  medium: 'Balanced resolution, soft shadows, moderate draw distance. Recommended for most laptops.',
  high: 'Sharper shadows, long draw distance and a soft glow. Needs a strong GPU.',
};

function Field({ label, help, children }: { label: string; help?: ReactNode; children: ReactNode }) {
  return (
    <div className="field">
      <div className="field-label">{label}</div>
      <div className="field-ctl">{children}</div>
      {help && <div className="field-help">{help}</div>}
    </div>
  );
}

const x100 = (v: number) => `${Math.round(v * 100)}%`;
const times = (v: number) => `${v.toFixed(2)}×`;

export function Settings({ game }: G) {
  useRev();
  const [to] = useState<Screen>(() => (store.get().prevScreen === 'paused' ? 'paused' : 'menu'));
  const [sec, setSec] = useState<Section>('graphics');
  const back = () => store.set({ screen: to });
  useBack(back);
  const s = save.settings;

  const handling = (patch: Partial<typeof s>) => {
    setSetting(patch);
    game.applyHandling();
  };
  const vol = (patch: Partial<typeof s>) => {
    setSetting(patch);
    audio.applyVolumes();
  };

  return (
    <div className={`screen page ia ${to === 'paused' ? 'over-world' : ''}`} data-nav-root>
      <ScreenHeader eyebrow="設定" title="Settings" onBack={back} />
      <div className="page-body settings">
        <nav className="set-nav" aria-label="Settings sections">
          {SECTIONS.map(([id, label, sub]) => (
            <button key={id} type="button" className={`set-tab ${sec === id ? 'on' : ''}`} data-autofocus={sec === id ? '' : undefined} onClick={() => setSec(id)} onFocus={() => setSec(id)}>
              <b>{label}</b>
              <small>{sub}</small>
            </button>
          ))}
        </nav>
        <section className="set-body panel" key={sec}>
          {sec === 'graphics' && (
            <>
              <Field label="Graphics quality" help={QUALITY_INFO[s.quality]}>
                <Seg<Quality>
                  value={s.quality}
                  options={[['low', 'Low'], ['medium', 'Medium'], ['high', 'High']]}
                  onChange={(v) => {
                    setSetting({ quality: v });
                    game.applyQuality();
                  }}
                />
              </Field>
              <Field label="Automatic performance" help="Lowers the render resolution when frames take too long, and raises it again when there is headroom.">
                <Toggle
                  value={s.autoQuality}
                  onChange={(v) => {
                    setSetting({ autoQuality: v });
                    if (!v) game.applyQuality();
                  }}
                />
              </Field>
              <Field label="FPS counter">
                <Toggle value={s.showFps} on="Show" off="Hide" onChange={(v) => setSetting({ showFps: v })} />
              </Field>
              <p className="set-note">Scenery density changes apply to the next map you load.</p>
            </>
          )}
          {sec === 'handling' && (
            <>
              <Field label="Handling model" help={s.handling === 'arcade' ? 'Forgiving and stable: only hard hits knock you off. Relaxed cruising.' : 'Weightier and less forgiving: smaller knocks can end in a crash.'}>
                <Seg<HandlingPreset> value={s.handling} options={[['arcade', 'Arcade'], ['sim', 'Simulation']]} onChange={(v) => handling({ handling: v })} />
              </Field>
              <Field label="Steering sensitivity">
                <Slider label="Steering sensitivity" value={s.steering} min={0.5} max={1.5} step={0.05} format={times} onChange={(v) => handling({ steering: v })} />
              </Field>
              <Field label="Gearbox" help={s.gearbox === 'manual' ? 'Shift with E / Q (RB / LB on a gamepad).' : 'The bike shifts for you.'}>
                <Seg<Gearbox> value={s.gearbox} options={[['auto', 'Automatic'], ['manual', 'Manual']]} onChange={(v) => handling({ gearbox: v })} />
              </Field>
              <Field label="Clutch assist" help={s.clutchAssist ? 'The clutch works itself when you shift.' : 'Hold Left Shift (right-stick click) to pull the clutch while shifting.'}>
                <Toggle value={s.clutchAssist} onChange={(v) => handling({ clutchAssist: v })} />
              </Field>
            </>
          )}
          {sec === 'camera' && (
            <>
              <Field label="Riding camera">
                <Seg<CamPref>
                  value={s.camera}
                  options={[['standard', 'Standard'], ['close', 'Close'], ['cinematic', 'Cinematic'], ['first', 'First person']]}
                  onChange={(v) => setSetting({ camera: v })}
                />
              </Field>
              <Field label="Camera distance">
                <Slider label="Camera distance" value={s.cameraDistance} min={0.7} max={1.5} step={0.05} format={times} onChange={(v) => setSetting({ cameraDistance: v })} />
              </Field>
              <Field label="Camera shake">
                <Toggle value={s.cameraShake} onChange={(v) => setSetting({ cameraShake: v })} />
              </Field>
              <Field label="Walking mouse sensitivity">
                <Slider label="Walking mouse sensitivity" value={s.mouseSens} min={0.5} max={2} step={0.05} format={times} onChange={(v) => setSetting({ mouseSens: v })} />
              </Field>
            </>
          )}
          {sec === 'audio' && (
            <>
              <Field label="Master volume">
                <Slider label="Master volume" value={s.master} min={0} max={1} step={0.05} format={x100} onChange={(v) => vol({ master: v })} />
              </Field>
              <Field label="Motorcycle">
                <Slider label="Motorcycle volume" value={s.engine} min={0} max={1} step={0.05} format={x100} onChange={(v) => vol({ engine: v })} />
              </Field>
              <Field label="Music">
                <Slider label="Music volume" value={s.music} min={0} max={1} step={0.05} format={x100} onChange={(v) => vol({ music: v })} />
              </Field>
              <Field label="Effects & interface">
                <Slider label="Effects volume" value={s.sfx} min={0} max={1} step={0.05} format={x100} onChange={(v) => vol({ sfx: v })} />
              </Field>
              <Field label="Voice">
                <Slider label="Voice volume" value={s.voice} min={0} max={1} step={0.05} format={x100} onChange={(v) => vol({ voice: v })} />
              </Field>
              <Field label="Music playback">
                <Toggle
                  value={s.musicOn}
                  onChange={(v) => {
                    audio.toggleMusic(v);
                    setSetting({});
                  }}
                />
              </Field>
            </>
          )}
          {sec === 'gameplay' && (
            <>
              <Field label="Objective markers" help="Markers in the world and on the minimap for the tracked activity.">
                <Toggle value={s.markers} onChange={(v) => setSetting({ markers: v })} />
              </Field>
              <Field label="Mission tracker" help="The objective panel in the top-left corner (toggle while riding with J).">
                <Toggle value={s.tracker} onChange={(v) => setSetting({ tracker: v })} />
              </Field>
              <Field label="Subtitles">
                <Seg<SubLang> value={s.subtitles} options={[['both', '日本語 + English'], ['ja', '日本語'], ['en', 'English']]} onChange={(v) => setSetting({ subtitles: v })} />
              </Field>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
