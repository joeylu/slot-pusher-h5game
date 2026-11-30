import { translate } from '../services/localization';

export function renderGameError(root: HTMLElement, error: unknown): void {
  console.error(error);
  const message = error instanceof Error ? error.message : String(error);
  const panel = document.createElement('main');
  panel.className = 'fatal-error';
  panel.setAttribute('role', 'alert');
  try {
    panel.textContent = translate('system:init.runtimeFailed', { message });
  } catch {
    panel.textContent = message;
  }
  root.replaceChildren(panel);
}
