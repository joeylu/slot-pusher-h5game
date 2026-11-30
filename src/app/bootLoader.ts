const BOOT_LOADER_STYLE_ID = 'geminants-boot-loader-style';
const BOOT_LOADER_ID = 'geminants-boot-loader';
const ROOT_ID = 'root';
const CONTRACT_VERSION = '1';
const FRAME_FALLBACK_MS = 160;

type GeminantsBootLoaderElements = {
  loader: HTMLElement;
  root: HTMLElement;
};

export function assertBootLoaderMarkup(): void {
  readGeminantsBootLoaderElements();
}

export async function waitForBootLoaderFirstPaint(): Promise<void> {
  readGeminantsBootLoaderElements();
  await waitForVisualFrame();
  await waitForVisualFrame();
}

export async function completeBootLoader(): Promise<void> {
  const { loader, root } = readGeminantsBootLoaderElements();
  if (!root.hasChildNodes()) {
    throw new Error('The registered ready screen completed without rendering entrance content.');
  }

  root.setAttribute('data-geminants-boot-ready', 'true');
  root.removeAttribute('aria-hidden');
  await waitForVisualFrame();
  await waitForVisualFrame();
  loader.remove();
}

export function releaseBootLoaderForInitFailure(): void {
  const { loader, root } = readGeminantsBootLoaderElements();
  root.setAttribute('data-geminants-boot-ready', 'true');
  root.removeAttribute('aria-hidden');
  loader.remove();
}

export function showBootLoaderFailure(error: unknown): void {
  const loader = document.getElementById(BOOT_LOADER_ID);
  if (loader) {
    loader.setAttribute('data-geminants-boot-state', 'error');
  }
  console.error('[GeminantsBootLoader] Game failed to load.', error);
}

function readGeminantsBootLoaderElements(): GeminantsBootLoaderElements {
  const style = document.getElementById(BOOT_LOADER_STYLE_ID);
  const loader = document.getElementById(BOOT_LOADER_ID);
  const root = document.getElementById(ROOT_ID);
  if (!style || !loader || !root) {
    throw new Error('Missing SDK-managed Geminants boot loader shell.');
  }
  if (loader.getAttribute('data-geminants-boot-loader') !== CONTRACT_VERSION) {
    throw new Error('Invalid Geminants boot loader contract version.');
  }
  if (!loader.querySelector('[data-geminants-boot-icon]') || !loader.querySelector('[data-geminants-boot-fallback]')) {
    throw new Error('Invalid SDK-managed Geminants boot loader structure.');
  }
  return { loader, root };
}

function waitForVisualFrame(): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      resolve();
    };
    const timeoutId = window.setTimeout(finish, FRAME_FALLBACK_MS);
    window.requestAnimationFrame(finish);
  });
}
