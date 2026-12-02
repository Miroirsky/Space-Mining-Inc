import {
  UpgradeSystem,
  type UpgradeStateView,
} from '../systems/UpgradeSystem';
import type { UpgradeId } from '../Value/Upgrades';

interface UpgradeCardRefs {
  readonly levelEl: HTMLElement;
  readonly currentMultEl: HTMLElement;
  readonly nextMultEl: HTMLElement;
  readonly costEl: HTMLElement;
  readonly buttonEl: HTMLButtonElement;
  readonly handleClick: () => void;
}

/**
 * Formats a multiplier in readable French decimal notation (e.g. `×1`, `×1,5`, `×2,25`, `×3,375`).
 */
export function formatMultiplier(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return `×${String(rounded).replace('.', ',')}`;
}

/**
 * Formats a Stone balance or cost cleanly without floating-point noise.
 */
export function formatStoneAmount(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  if (Number.isInteger(rounded)) {
    return rounded.toLocaleString('fr-FR');
  }
  return rounded
    .toLocaleString('fr-FR', { maximumFractionDigits: 2 })
    .replace('.', ',');
}

/**
 * Renders and updates the Upgrades HUD panel from `UpgradeSystem` state without duplicating
 * per-upgrade UI logic. Automatically disables buy buttons when Stone is insufficient.
 */
export class UpgradePanel {
  private readonly container: HTMLElement;
  private readonly upgradeSystem: UpgradeSystem;
  private readonly cards = new Map<UpgradeId, UpgradeCardRefs>();
  private readonly unsubscribeUpgrades: () => void;

  private readonly stopPointerPropagation = (event: PointerEvent): void => {
    event.stopPropagation();
  };

  constructor(container: HTMLElement, upgradeSystem: UpgradeSystem) {
    this.container = container;
    this.upgradeSystem = upgradeSystem;

    this.container.addEventListener('pointerdown', this.stopPointerPropagation);
    this.buildCards(this.upgradeSystem.getAllUpgradeStates());

    this.unsubscribeUpgrades = this.upgradeSystem.onChange((states) => {
      this.syncCards(states);
    });
  }

  public destroy(): void {
    this.unsubscribeUpgrades();
    this.container.removeEventListener(
      'pointerdown',
      this.stopPointerPropagation,
    );

    for (const refs of this.cards.values()) {
      refs.buttonEl.removeEventListener('click', refs.handleClick);
    }
    this.cards.clear();
    this.container.replaceChildren();
  }

  private buildCards(states: readonly UpgradeStateView[]): void {
    this.container.replaceChildren();

    const header = document.createElement('div');
    header.className = 'upgrades-header';
    header.textContent = 'Améliorations';
    this.container.appendChild(header);

    const list = document.createElement('div');
    list.className = 'upgrades-list';
    this.container.appendChild(list);

    for (let i = 0; i < states.length; i++) {
      const state = states[i]!;
      const card = document.createElement('div');
      card.className = 'upgrade-card';

      const topRow = document.createElement('div');
      topRow.className = 'upgrade-card-top';

      const nameEl = document.createElement('span');
      nameEl.className = 'upgrade-name';
      nameEl.textContent = state.name;

      const levelEl = document.createElement('span');
      levelEl.className = 'upgrade-level';

      topRow.append(nameEl, levelEl);

      const multRow = document.createElement('div');
      multRow.className = 'upgrade-multipliers';

      const currentMultEl = document.createElement('span');
      currentMultEl.className = 'upgrade-mult-current';

      const arrowEl = document.createElement('span');
      arrowEl.className = 'upgrade-mult-arrow';
      arrowEl.textContent = '→';

      const nextMultEl = document.createElement('span');
      nextMultEl.className = 'upgrade-mult-next';

      multRow.append(currentMultEl, arrowEl, nextMultEl);

      const bottomRow = document.createElement('div');
      bottomRow.className = 'upgrade-card-bottom';

      const costEl = document.createElement('span');
      costEl.className = 'upgrade-cost';

      const buttonEl = document.createElement('button');
      buttonEl.type = 'button';
      buttonEl.className = 'upgrade-buy-btn';
      buttonEl.textContent = 'Acheter';

      const upgradeId = state.id;
      const handleClick = (): void => {
        this.upgradeSystem.purchase(upgradeId);
        buttonEl.blur();
      };
      buttonEl.addEventListener('click', handleClick);

      bottomRow.append(costEl, buttonEl);
      card.append(topRow, multRow, bottomRow);
      list.appendChild(card);

      this.cards.set(upgradeId, {
        levelEl,
        currentMultEl,
        nextMultEl,
        costEl,
        buttonEl,
        handleClick,
      });
    }

    this.syncCards(states);
  }

  private syncCards(states: readonly UpgradeStateView[]): void {
    for (let i = 0; i < states.length; i++) {
      const state = states[i]!;
      const refs = this.cards.get(state.id);
      if (!refs) {
        continue;
      }

      refs.levelEl.textContent = `Niv. ${state.level}`;
      refs.currentMultEl.textContent = `Actuel ${formatMultiplier(state.currentMultiplier)}`;
      refs.nextMultEl.textContent = `Suiv. ${formatMultiplier(state.nextMultiplier)}`;
      refs.costEl.textContent = `${formatStoneAmount(state.nextCost)} Stone`;
      refs.buttonEl.disabled = !state.canAfford;
    }
  }
}
