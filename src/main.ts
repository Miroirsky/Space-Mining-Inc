import './styles/main.css';
import { Game } from './core/Game';

const mountElement = document.querySelector<HTMLElement>('#app');
if (!mountElement) {
  throw new Error('Impossible de trouver le conteneur #app dans index.html.');
}

const game = new Game(mountElement);

void game.start().catch((error: unknown) => {
  console.error('Erreur critique lors du démarrage de Space Miners Inc.:', error);
});

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    game.destroy();
  });
}
