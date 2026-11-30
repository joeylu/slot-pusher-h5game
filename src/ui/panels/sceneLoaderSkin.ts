import ovenArtUrl from '../../assets/pixel/bear-bakery-loader-oven.png';
import { bakeryInk } from '../../assets/pixel/bearBakeryPalette';

export type SceneLoaderSkinParts = {
  overlay: HTMLDivElement;
  panel: HTMLElement;
  artwork: HTMLDivElement;
  track: HTMLDivElement;
  fill: HTMLDivElement;
  percentage: HTMLDivElement;
  stageLabel: HTMLDivElement;
  errorRegion: HTMLDivElement;
  errorMessage: HTMLDivElement;
  retryButton: HTMLButtonElement;
  backButton: HTMLButtonElement;
};

export type SceneLoaderSkinSettings = {
  showPercentage?: boolean;
  showStageLabel?: boolean;
  onStateChange?(state: SceneLoaderSkinState): void;
};

export type SceneLoaderSkinState = {
  readonly sceneId: string;
  readonly stage: 'music' | 'sfx' | 'images' | 'video' | 'contentVoice';
  readonly progress: number;
  readonly status: 'loading' | 'failed';
};

export function applySceneLoaderSkin(parts: SceneLoaderSkinParts): SceneLoaderSkinSettings | void {
  const { overlay, panel, artwork, track, fill, percentage, stageLabel, errorRegion, retryButton, backButton } = parts;
  Object.assign(overlay.style, {
    position: 'fixed', inset: '0', zIndex: '2147483646', display: 'grid', placeItems: 'center',
    padding: 'clamp(12px, 3vw, 24px)', boxSizing: 'border-box', color: bakeryInk.cream,
    background: 'radial-gradient(ellipse at 50% 42%, #523019 0%, #2a190f 54%, #170d08 100%)',
    fontFamily: '"Trebuchet MS", "Microsoft YaHei", system-ui, sans-serif',
  });
  Object.assign(panel.style, {
    width: 'min(520px, 100%)', boxSizing: 'border-box', textAlign: 'center',
    padding: '20px clamp(12px, 4vw, 24px) 20px',
    background: 'linear-gradient(180deg, #50301e 0%, #2c1a11 76%, #26160d 100%)',
    border: '4px solid #a87b49',
    clipPath: 'polygon(12px 0, calc(100% - 12px) 0, 100% 12px, 100% calc(100% - 12px), calc(100% - 12px) 100%, 12px 100%, 0 calc(100% - 12px), 0 12px)',
    boxShadow: 'inset 0 0 0 3px #4b4628, inset 0 0 0 5px #332216, inset 0 -8px #24150d',
  });
  Object.assign(artwork.style, {
    width: 'min(100%, 360px, 43vh)', height: 'auto', aspectRatio: '360 / 376',
    margin: '0 auto 20px', border: '2px solid #705334',
    background: `url("${ovenArtUrl}") center / contain no-repeat #27170f`,
    boxShadow: '0 5px 14px #190e08aa',
    imageRendering: 'pixelated',
  });
  Object.assign(track.style, {
    position: 'relative', height: '28px', overflow: 'hidden', borderRadius: '2px',
    background: '#21140c', border: '2px solid #946237',
  });
  Object.assign(fill.style, {
    position: 'absolute', inset: '0', transformOrigin: 'left center',
    background: 'linear-gradient(180deg, #d9943d 0%, #bb7227 57%, #93501e 100%)',
    boxShadow: 'inset 0 2px #f0bc72, inset 0 -3px #8b4a1c',
    transition: 'transform 120ms ease-out',
  });
  Object.assign(percentage.style, {
    position: 'relative', zIndex: '1', display: 'grid', placeItems: 'center', height: '100%',
    color: bakeryInk.cream, fontSize: '14px', fontWeight: '800', fontVariantNumeric: 'tabular-nums',
    textShadow: '1px 1px #21150f, -1px -1px #21150f, 1px -1px #21150f, -1px 1px #21150f',
  });
  Object.assign(stageLabel.style, { marginTop: '12px', color: bakeryInk.cream, fontSize: '14px', lineHeight: '1.4' });
  Object.assign(errorRegion.style, { marginTop: '18px' });
  Object.assign(retryButton.style, buttonStyle('#87502c'));
  Object.assign(backButton.style, buttonStyle(bakeryInk.olive), { marginLeft: '10px' });
  return { showPercentage: true, showStageLabel: true };
}

function buttonStyle(background: string): Partial<CSSStyleDeclaration> {
  return {
    minWidth: '104px', minHeight: '44px', padding: '10px 14px', border: '2px solid ' + bakeryInk.brass, borderRadius: '2px',
    background, color: bakeryInk.cream, fontSize: '15px', fontWeight: '700', cursor: 'pointer',
    boxShadow: 'inset 0 2px #d4aa71, 0 3px #21150f',
  };
}
