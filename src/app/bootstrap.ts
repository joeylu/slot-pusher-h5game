import { assertBootLoaderMarkup, completeBootLoader, releaseBootLoaderForInitFailure } from './bootLoader';
import { initializeLocalization } from '../services/localization';
import { showGameMenu } from './gameRuntime';
import { createSlotPusherGame } from '../game/createSlotPusherGame';
import { renderGameError } from './renderGameError';

export async function initializeH5Game(): Promise<void> {
  assertBootLoaderMarkup();
  const root = document.getElementById('root');
  if (!root) throw new Error('Missing game mount element.');

  await initializeLocalization();
  await showGameMenu(root, createSlotPusherGame());
  await completeBootLoader();
}

export function renderInitFailure(error: unknown): void {
  const root = document.getElementById('root');
  if (!root) throw new Error('Missing game mount element.');

  renderGameError(root, error);
  releaseBootLoaderForInitFailure();
}
