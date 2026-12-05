// Overlays shown over any screen once the game has started: banner, toasts,
// subtitles and the FPS meter.
import { useStore } from '../store';
import { save } from '../../game/save';
import { useRev } from '../util';

const TOAST_ICON: Record<string, string> = {
  achievement: '★',
  discovery: '◎',
  collectible: '✦',
  reward: '¥',
  warning: '!',
  info: 'i',
};

export function Banner() {
  const b = useStore((s) => s.banner);
  if (!b) return null;
  return (
    <div className="banner" key={b.key} role="status">
      <div className="banner-title">{b.title}</div>
      {b.sub && <div className="banner-sub">{b.sub}</div>}
    </div>
  );
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const screen = useStore((s) => s.screen);
  if (!toasts.length) return null;
  const inWorld = screen === 'play' || screen === 'dialog' || screen === 'photo';
  return (
    <div className={`toasts ${inWorld ? 'in-world' : ''}`} aria-live="polite">
      {toasts.map((t) => (
        <div key={t.key} className={`toast ${t.kind}`}>
          <span className="toast-ico">{TOAST_ICON[t.kind] ?? 'i'}</span>
          <span className="toast-txt">
            <b>{t.title}</b>
            {t.body && <span>{t.body}</span>}
          </span>
        </div>
      ))}
    </div>
  );
}

export function Subtitles() {
  const sub = useStore((s) => s.subtitle);
  useRev();
  if (!sub) return null;
  const mode = save.settings.subtitles;
  return (
    <div className="subs" key={sub.key}>
      {sub.speaker && <div className="subs-who">{sub.speaker}</div>}
      {mode !== 'en' && sub.ja && <div className="subs-ja">{sub.ja}</div>}
      {mode !== 'ja' && sub.en && <div className="subs-en">{sub.en}</div>}
    </div>
  );
}

export function FpsMeter() {
  useRev();
  const fps = useStore((s) => s.fps);
  const res = useStore((s) => s.resScale);
  if (!save.settings.showFps || !fps) return null;
  return (
    <div className={`fps ${fps < 30 ? 'bad' : fps < 50 ? 'warn' : ''}`}>
      {fps} FPS · {Math.round(res * 100)}% res
    </div>
  );
}
