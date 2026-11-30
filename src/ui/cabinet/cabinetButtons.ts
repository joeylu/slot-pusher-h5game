import '@pixi/layout';
import { LayoutContainer } from '@pixi/layout/components';
import { Button } from '@pixi/ui';
import { Container, Rectangle, type Graphics, type Texture } from 'pixi.js';
import { pixelTexture } from '../../assets/pixel/cabinetArt';
import { bearBakeryMenuButtonPalettes, createBearBakeryMenuButton } from '../../assets/pixel/bearBakeryMenuArt';
import { createBearBakeryPaytableButton } from '../../assets/pixel/bearBakeryPaytableArt';
import { toCabinetPixels } from './cabinetGeometry';
import { artSprite, label, updateText } from './cabinetDisplayObjects';

const buttonPalettes = {
  bakeryAmber: { rim: '#b17d3e', face: '#bb7929', top: '#cb8c37', edge: '#583421', gleam: '#edba67', labelInk: '#26170e' },
  bakeryOlive: { rim: '#a48b56', face: '#464624', top: '#57552e', edge: '#252414', gleam: '#c9af78', labelInk: '#fff0cd' },
  bakeryCopper: { rim: '#bc8156', face: '#83422a', top: '#9a512f', edge: '#462317', gleam: '#edb384', labelInk: '#fff0cd' },
  cabinetAmber: { rim: '#d99742', face: '#ca862b', top: '#df9b35', edge: '#774218', gleam: '#f7cf82', labelInk: '#261509' },
  cabinetCopper: { rim: '#c1855a', face: '#934c33', top: '#ad5d3f', edge: '#5a2b1d', gleam: '#e9b98f', labelInk: '#fff0cd' },
  ...bearBakeryMenuButtonPalettes,
  paytableGold: { labelInk: '#2a1509' },
};

type ControlSkin = keyof typeof buttonPalettes;

function getButtonTexture(skin: ControlSkin, width: number, height: number) {
  if (skin === 'paytableGold') return createBearBakeryPaytableButton(width, height);
  if (skin === 'menuAmber' || skin === 'menuOlive' || skin === 'menuCopper') {
    return createBearBakeryMenuButton(skin, width, height);
  }
  const palette = buttonPalettes[skin];
  return pixelTexture('beveled arcade button ' + skin, width, height, (p) => {
    p.cut('#101120', 0, 3, width, height - 3, 5);
    p.cut(palette.edge, 1, 1, width - 2, height - 3, 5);
    p.cut(palette.rim, 1, 0, width - 2, height - 7, 4);
    p.cut(palette.face, 2, 2, width - 4, height - 11, 3);
    p.rect(palette.top, 5, 3, width - 10, Math.round(height / 4));
    p.rect(palette.gleam, 6, 2, width - 12, 1);
    p.rect(palette.top, 4, 4, 2, 2);
    p.rect(palette.edge, 5, height - 8, width - 10, 1);
  });
}

export function addButtonRow(parent: Container, x: number, y: number, width: number, height: number, gap: number) {
  const row = new LayoutContainer({
    layout: { width: toCabinetPixels(width), height: toCabinetPixels(height), flexDirection: 'row', alignItems: 'center', gap: toCabinetPixels(gap) },
  });
  row.eventMode = 'passive';
  row.position.set(toCabinetPixels(x), toCabinetPixels(y));
  parent.addChild(row);
  return row;
}

export function createCabinetButtonFactory(ownedTextures: Texture[]) {
  const controlTextures = new Map<string, Texture>();

  return function addButton(parent: Container, x: number, y: number, width: number, height: number,
    size: number, initialSkin: ControlSkin, action: () => void, adornment?: Graphics, faceTexture?: Texture) {
    const button = new Container({ x: toCabinetPixels(x), y: toCabinetPixels(y) });
    const isMenuButton = initialSkin.startsWith('menu');
    const hitWidth = Math.max(width, 50);
    const hitHeight = Math.max(height, isMenuButton ? 42 : 50);
    button.hitArea = new Rectangle(
      toCabinetPixels((width - hitWidth) / 2), toCabinetPixels((height - hitHeight) / 2), toCabinetPixels(hitWidth), toCabinetPixels(hitHeight),
    );
    button.interactiveChildren = false;
    button.tabIndex = 0;
    if (parent instanceof LayoutContainer) {
      button.layout = { width: toCabinetPixels(width), height: toCabinetPixels(height), flexShrink: 0 };
    }
    const control = new Button(button);

    function skinTexture(skin: ControlSkin) {
      if (faceTexture) return faceTexture;
      const key = `${skin}-${width}-${height}`;
      const existing = controlTextures.get(key);
      if (existing) return existing;
      const texture = getButtonTexture(skin, width, height);
      controlTextures.set(key, texture);
      ownedTextures.push(texture);
      return texture;
    }

    let activeSkin = initialSkin;
    const plate = artSprite(skinTexture(activeSkin));
    if (faceTexture) plate.setSize(toCabinetPixels(width), toCabinetPixels(height));
    const text = label(width / 2, height / 2 - 2, size, buttonPalettes[activeSkin].labelInk, { weight: '900' });
    if (isMenuButton) text.style.stroke = { color: '#6b391c', width: toCabinetPixels(1.4) };
    const visual = new Container();
    visual.addChild(plate, text);
    if (adornment) {
      adornment.position.set(toCabinetPixels(width / 2), toCabinetPixels(height / 2 - 2));
      visual.addChild(adornment);
    }
    button.addChild(visual);
    parent.addChild(button);

    function release() {
      visual.y = 0;
      visual.tint = 0xffffff;
    }

    control.onDown.connect(() => { visual.y = toCabinetPixels(3); visual.tint = 0xe1b1b6; });
    control.onUp.connect(release);
    control.onUpOut.connect(release);
    control.onOut.connect(release);
    button.on('pointercancel', release);
    control.onPress.connect((_button, event) => {
      release();
      if (control.enabled && event?.isPrimary !== false) action();
    });

    return {
      button,
      paint(value: string, enabled: boolean, skin = initialSkin, accessibleName = value) {
        updateText(text, value, width - (isMenuButton ? 36 : 12));
        if (adornment) adornment.visible = value === '';
        button.accessibleTitle = accessibleName;
        button.accessibleHint = accessibleName;
        button.accessible = enabled;
        control.enabled = enabled;
        const cabinetSkin = skin === 'cabinetAmber' || skin === 'cabinetCopper';
        button.alpha = enabled ? 1 : cabinetSkin ? 0.68 : 0.52;
        if (!enabled) release();
        if (skin !== activeSkin) {
          activeSkin = skin;
          plate.texture = skinTexture(skin);
          text.style.fill = buttonPalettes[skin].labelInk;
        }
      },
    };
  };
}
