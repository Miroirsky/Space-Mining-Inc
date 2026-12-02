import './styles/main.css';
import { Game } from './core/Game';
import { formatStoneAmount, UpgradePanel } from './ui/UpgradePanel';

const mountElement = document.querySelector<HTMLElement>('#app');
if (!mountElement) {
  throw new Error('Impossible de trouver le conteneur #app dans index.html.');
}

const game = new Game(mountElement);

const generateButton = document.querySelector<HTMLButtonElement>(
  '#generate-asteroid-btn',
);
const stoneCountElement =
  document.querySelector<HTMLElement>('#stone-count');
const upgradesContainer =
  document.querySelector<HTMLElement>('#upgrades-panel');

const upgradePanel = upgradesContainer
  ? new UpgradePanel(upgradesContainer, game.upgrades)
  : null;

const stopButtonPointerPropagation = (event: PointerEvent): void => {
  event.stopPropagation();
};

const handleGenerateClick = (): void => {
  game.generateAsteroid();
  generateButton?.blur();
};

const unsubscribeResources = game.resources.onChange((snapshot) => {
  if (stoneCountElement) {
    stoneCountElement.textContent = formatStoneAmount(snapshot.stone);
  }
});

if (stoneCountElement) {
  stoneCountElement.textContent = formatStoneAmount(game.resources.getStone());
}

generateButton?.addEventListener('pointerdown', stopButtonPointerPropagation);
generateButton?.addEventListener('click', handleGenerateClick);

void game.start().catch((error: unknown) => {
  console.error('Erreur critique lors du démarrage de Space Miners Inc.:', error);
});

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    unsubscribeResources();
    upgradePanel?.destroy();
    generateButton?.removeEventListener(
      'pointerdown',
      stopButtonPointerPropagation,
    );
    generateButton?.removeEventListener('click', handleGenerateClick);
    game.destroy();
  });
}
