import { createRoot } from 'react-dom/client';
import './ui/styles.css';
import { Game } from './game/Game';
import { App } from './ui/App';

const game = new Game(document.getElementById('game-root')!);
(window as unknown as { game: Game }).game = game;
createRoot(document.getElementById('ui-root')!).render(<App game={game} />);
