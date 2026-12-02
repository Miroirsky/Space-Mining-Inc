import './styles/main.css';
import { Game } from './core/Game';

const mountElement = document.querySelector<HTMLElement>('#app');
if (!mountElement) {
  throw new Error('Impossible de trouver le conteneur #app dans index.html.');
}

const game = new Game(mountElement);

const generateButton = document.querySelector<HTMLButtonElement>(
  '#generate-asteroid-btn',
);

const stopButtonPointerPropagation = (event: PointerEvent): void => {
  event.stopPropagation();
};

const handleGenerateClick = (): void => {
  game.generateAsteroid();
  generateButton?.blur();
};

generateButton?.addEventListener('pointerdown', stopButtonPointerPropagation);
generateButton?.addEventListener('click', handleGenerateClick);

void game.start().catch((error: unknown) => {
  console.error('Erreur critique lors du démarrage de Space Miners Inc.:', error);
});

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    generateButton?.removeEventListener(
      'pointerdown',
      stopButtonPointerPropagation,
    );
    generateButton?.removeEventListener('click', handleGenerateClick);
    game.destroy();
  });
}
