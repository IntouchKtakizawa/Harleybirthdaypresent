// Roadbound UI root: picks the screen from the store and mounts the overlays.
import { useEffect } from 'react';
import type { Game } from '../game/Game';
import { useStore } from './store';
import { installNav, onScreen } from './nav';
import { Boot, Controls, Credits, Loading, MainMenu } from './screens/Menus';
import { Maps } from './screens/Maps';
import { Garage } from './screens/Garage';
import { Settings } from './screens/Settings';
import { Pause } from './screens/Pause';
import { MapView } from './screens/MapView';
import { Dialog, PhotoBar, Shop } from './screens/Overlays';
import { Hud } from './hud/Hud';
import { Banner, FpsMeter, Subtitles, Toasts } from './hud/Feed';

export function App({ game }: { game: Game }) {
  const screen = useStore((s) => s.screen);
  const started = useStore((s) => s.started);

  useEffect(() => installNav(), []);
  useEffect(() => onScreen(screen), [screen]);

  const inWorld = screen === 'play' || screen === 'dialog' || screen === 'shop';
  return (
    <>
      {screen === 'boot' && <Boot game={game} />}
      {screen === 'menu' && <MainMenu game={game} />}
      {screen === 'maps' && <Maps game={game} />}
      {screen === 'garage' && <Garage game={game} />}
      {screen === 'settings' && <Settings game={game} />}
      {screen === 'controls' && <Controls />}
      {screen === 'credits' && <Credits />}
      {screen === 'loading' && <Loading />}
      {inWorld && <Hud game={game} />}
      {screen === 'paused' && <Pause game={game} />}
      {screen === 'mapView' && <MapView game={game} />}
      {screen === 'shop' && <Shop game={game} />}
      {screen === 'dialog' && <Dialog game={game} />}
      {screen === 'photo' && <PhotoBar game={game} />}
      {started && (
        <>
          {inWorld && <Banner />}
          <Toasts />
          <Subtitles />
          <FpsMeter />
        </>
      )}
    </>
  );
}
