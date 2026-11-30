import '@pixi/layout';
import { LayoutContainer } from '@pixi/layout/components';
import { Container, Graphics, type Texture } from 'pixi.js';
import { pixelTexture } from '../../assets/pixel/cabinetArt';
import { bakeryInk } from '../../assets/pixel/bearBakeryPalette';
import { DESIGN_HEIGHT, DESIGN_WIDTH } from '../../config/layout';
import type { createCabinetButtonFactory } from './cabinetButtons';
import { artSprite } from './cabinetDisplayObjects';
import { toCabinetPixels } from './cabinetGeometry';
import type { CabinetCallbacks, CabinetCopy } from './cabinetModel';

function panelTexture(width: number, height: number) {
  return pixelTexture('bear bakery cabinet panel', width, height, (p) => {
    p.cut(bakeryInk.shadow, 0, 5, width, height - 5, 11);
    p.cut(bakeryInk.olive, 0, 0, width, height - 6, 11);
    p.cut(bakeryInk.brass, 2, 2, width - 4, height - 11, 9);
    p.cut(bakeryInk.oliveLight, 4, 5, width - 8, height - 16, 7);
    p.cut(bakeryInk.walnut, 6, 7, width - 12, height - 20, 7);
    p.cut(bakeryInk.cocoa, 7, 8, width - 14, height - 22, 6);
    p.rect(bakeryInk.copper, 14, 11, width - 28, 2);
    p.rect('#d9b483', 15, 2, width - 30, 1);
    for (const x of [8, width - 13]) {
      p.rect(bakeryInk.amber, x, 10, 4, 3);
      p.rect(bakeryInk.amber, x, height - 19, 4, 3);
    }
  });
}

type SettingsCallbacks = Pick<CabinetCallbacks, 'settingsChanged' | 'showRules' | 'pause' | 'toggleSound' | 'toggleLocale'>;

export function createCabinetSettingsMenu(
  parent: Container,
  addButton: ReturnType<typeof createCabinetButtonFactory>,
  ownedTextures: Texture[],
  callbacks: SettingsCallbacks,
  refresh: () => void,
) {
  let menuOpen = false;

  const menuShade = new Graphics().rect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT)
    .fill({ color: '#26150c', alpha: 0.28 });
  menuShade.eventMode = 'static';
  const menu = new Container({ label: 'cabinet settings' });
  parent.addChild(menuShade, menu);
  const menuMetal = panelTexture(167, 218);
  ownedTextures.push(menuMetal);
  menu.addChild(artSprite(menuMetal, 163, 55));
  const menuColumn = new LayoutContainer({
    layout: { width: toCabinetPixels(144), height: toCabinetPixels(198), flexDirection: 'column',
      alignItems: 'center', gap: toCabinetPixels(3) },
  });
  menuColumn.eventMode = 'passive';
  menuColumn.position.set(toCabinetPixels(174), toCabinetPixels(66));
  menu.addChild(menuColumn);
  const menuSound = addButton(menuColumn, 0, 0, 143, 46, 14, 'bakeryCopper', callbacks.toggleSound);
  const menuLanguage = addButton(menuColumn, 0, 0, 143, 46, 14, 'bakeryCopper', callbacks.toggleLocale);
  const menuRules = addButton(menuColumn, 0, 0, 143, 46, 14, 'bakeryCopper', () => {
    close();
    callbacks.showRules();
  });
  const menuPause = addButton(menuColumn, 0, 0, 143, 46, 14, 'bakeryCopper', () => {
    close();
    callbacks.pause();
  });
  const menuIcon = new Graphics()
    .rect(toCabinetPixels(-8), toCabinetPixels(-6), toCabinetPixels(16), toCabinetPixels(1)).fill('#d4b9a8')
    .rect(toCabinetPixels(-8), toCabinetPixels(-0.5), toCabinetPixels(16), toCabinetPixels(1)).fill('#d4b9a8')
    .rect(toCabinetPixels(-8), toCabinetPixels(5), toCabinetPixels(16), toCabinetPixels(1)).fill('#d4b9a8')
    .rect(toCabinetPixels(-3), toCabinetPixels(-7), toCabinetPixels(3), toCabinetPixels(3)).fill('#fff0ce')
    .rect(toCabinetPixels(3), toCabinetPixels(-1.5), toCabinetPixels(3), toCabinetPixels(3)).fill('#fff0ce')
    .rect(toCabinetPixels(-5), toCabinetPixels(4), toCabinetPixels(3), toCabinetPixels(3)).fill('#fff0ce');
  const menuToggle = addButton(parent, 288, 21, 39, 29, 19, 'cabinetCopper', () => {
    menuOpen = !menuOpen;
    callbacks.settingsChanged?.(menuOpen);
    refresh();
  }, menuIcon);

  function close() {
    if (!menuOpen) return;
    menuOpen = false;
    callbacks.settingsChanged?.(false);
    refresh();
  }

  function paint(c: CabinetCopy, soundOn: boolean, isPlaying: boolean, showingCashOut: boolean) {
    menuToggle.button.visible = isPlaying;
    menuToggle.paint(menuOpen ? '×' : '', isPlaying && !showingCashOut, menuOpen ? 'cabinetAmber' : 'cabinetCopper',
      c.settings ?? c.pause);
    menu.visible = isPlaying && menuOpen;
    menuShade.visible = menu.visible;
    menuSound.paint(soundOn ? c.soundOn : c.soundOff, menu.visible, soundOn ? 'bakeryOlive' : 'bakeryCopper');
    menuLanguage.paint(c.language, menu.visible);
    menuRules.paint(c.rules, menu.visible);
    menuPause.paint(c.pause, menu.visible);
  }

  return {
    get isOpen() { return menuOpen; },
    close,
    dismiss() { menuOpen = false; },
    paint,
  };
}
