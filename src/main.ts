import { showBootLoaderFailure, waitForBootLoaderFirstPaint } from './app/bootLoader';

void startGame();

async function startGame(): Promise<void> {
  let runtime: typeof import('./app/bootstrap');

  try {
    await waitForBootLoaderFirstPaint();
    await import('pixi.js/particle-container');
    [runtime] = await Promise.all([
      import('./app/bootstrap'),
      import('./styles/game.css'),
    ]);
  } catch (error) {
    showBootLoaderFailure(error);
    return;
  }

  try {
    await runtime.initializeH5Game();
  } catch (error) {
    try {
      runtime.renderInitFailure(error);
    } catch {
      showBootLoaderFailure(error);
    }
  }
}
