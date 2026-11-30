import { FancyButton } from '@pixi/ui';
import { Container, Graphics, Text } from 'pixi.js';
import { bakeryInk } from '../../assets/pixel/bearBakeryPalette';
import { translate } from '../../services/localization';
import { createBakeryBearBadge } from '../cabinet/bearBakeryPanelArt';

export type PausePanelSkinSoundEvent = 'resume' | 'menu' | 'hover' | 'press';

export type PausePanelSkinSoundHandler = (event: PausePanelSkinSoundEvent) => void;

export type PausePanelMotion = {
  to(target: Container, props: { alpha?: number; scale?: number }, durationMs?: number): void;
};

export type PausePanelSkinOptions = {
  width: number;
  height: number;
  menuVisible: boolean;
  onResume: () => void;
  onMenu: () => void;
  playSound?: PausePanelSkinSoundHandler;
  motion: PausePanelMotion;
};

export function createPausePanelSkin(options: PausePanelSkinOptions): Container {
  const { width, height, menuVisible, onResume, onMenu, playSound, motion } = options;
  const root = new Container({ label: 'geminants-pause-panel' });
  const panelWidth = 392;
  const buttonWidth = 286;
  const panelHeight = menuVisible ? 326 : 282;
  const panel = new Container({ label: 'bear bakery pause cabinet' });
  const panelScale = Math.min(width * 0.72 / panelWidth, height * 0.76 / panelHeight);
  panel.scale.set(panelScale);
  panel.position.set((width - panelWidth * panelScale) / 2, height * 0.46 - panelHeight * panelScale / 2);

  const backdrop = new Graphics()
    .rect(0, 0, width, height)
    .fill({ color: '#20120b', alpha: 0.54 });
  backdrop.eventMode = 'static';

  const body = new Graphics()
    .roundRect(0, 25, panelWidth, panelHeight - 21, 40).fill('#21150e')
    .roundRect(2, 23, panelWidth - 4, panelHeight - 24, 38).fill('#c19e64')
    .roundRect(5, 26, panelWidth - 10, panelHeight - 30, 35).fill('#504c2b')
    .roundRect(10, 30, panelWidth - 20, panelHeight - 39, 32).fill('#9b7748')
    .roundRect(13, 33, panelWidth - 26, panelHeight - 45, 29).fill('#302017')
    .roundRect(19, 38, panelWidth - 38, panelHeight - 58, 24).fill('#503021');
  for (const x of [7, panelWidth - 7]) {
    for (const y of [89, panelHeight - 45]) {
      body.chamferRect(x - 8, y - 8, 16, 16, 3).fill('#492d1e')
        .chamferRect(x - 6, y - 7, 12, 13, 2).fill('#ab6d48')
        .rect(x - 4, y - 6, 2, 11).fill('#edb284');
    }
  }
  for (const x of [32, panelWidth - 32]) {
    body.circle(x, 52, 5).circle(x, panelHeight - 30, 5).fill('#2c2014');
    body.circle(x, 51, 2.5).circle(x, panelHeight - 31, 2.5).fill('#d5ab6b');
  }
  for (const x of [61, panelWidth - 121]) {
    for (const [offset, y, length] of [[6, 114, 48], [0, 126, 60], [6, 138, 48]] as const) {
      body.roundRect(x + offset, y, length, 5, 2).fill('#b76d4b');
    }
  }
  const marquee = new Graphics()
    .roundRect(62, 3, 268, 70, 32).fill('#21150e')
    .roundRect(64, 0, 264, 67, 31).fill('#d9b67c')
    .roundRect(69, 4, 254, 58, 27).fill('#786542')
    .roundRect(72, 7, 248, 52, 24).fill('#494326');
  for (const x of [92, panelWidth - 92]) {
    marquee.circle(x, 33, 13).fill('#81501f')
      .circle(x, 33, 10).fill('#d6872c')
      .circle(x, 32, 7).fill('#ffba46')
      .circle(x, 32, 4).fill('#ffeab1');
  }
  const badge = createBakeryBearBadge();
  badge.scale.set(1.98);
  badge.position.set(panelWidth / 2, 122);

  const title = new Text({
    text: translate('system:pause.title'),
    style: {
      fill: bakeryInk.cream,
      fontFamily: ['Trebuchet MS', 'Microsoft YaHei', 'sans-serif'],
      fontSize: 36,
      fontWeight: '900',
    },
  });
  title.anchor.set(0.5);
  title.position.set(panelWidth / 2, 32);
  if (title.width > 166) title.scale.set(166 / title.width);

  const resumeButton = createPauseButton(
    translate('system:pause.resume'),
    '#c48128',
    '#db9635',
    '#a46523',
    onResume,
    motion,
    playSound,
    buttonWidth, 64, 30,
  );
  resumeButton.position.set(panelWidth / 2, menuVisible ? 204 : 211);

  root.addChild(backdrop, panel);
  panel.addChild(body, marquee, title, badge, resumeButton);
  if (menuVisible) {
    const menuButton = createPauseButton(
      translate('system:pause.menu'),
      bakeryInk.olive,
      bakeryInk.oliveLight,
      '#393821',
      onMenu,
      motion,
      playSound,
      buttonWidth, 57, 27,
    );
    menuButton.position.set(panelWidth / 2, 276);
    panel.addChild(menuButton);
  }
  root.alpha = 0;
  motion.to(root, { alpha: 1 }, 140);
  return root;
}

function createPauseButton(label: string, fill: string, hoverFill: string, pressedFill: string, onPress: () => void, motion: PausePanelMotion, playSound: PausePanelSkinSoundHandler | undefined, width: number, height: number, fontSize: number): FancyButton {
  const button = new FancyButton({
    defaultView: createPauseButtonView(fill, width, height),
    hoverView: createPauseButtonView(hoverFill, width, height),
    pressedView: createPauseButtonView(pressedFill, width, height),
    text: new Text({
      text: label,
      style: {
        fill: bakeryInk.cream,
        fontFamily: ['Trebuchet MS', 'Microsoft YaHei', 'sans-serif'],
      fontSize,
      fontWeight: '900',
      stroke: { color: '#7a4828', width: 2 },
      },
    }),
    anchor: 0.5,
    padding: 8,
  });

  button.onHover.connect(() => {
    motion.to(button, { scale: 1.03 }, 80);
    playSound?.('hover');
  });
  button.onOut.connect(() => motion.to(button, { scale: 1 }, 80));
  button.onDown.connect(() => {
    motion.to(button, { scale: 0.97 }, 70);
    playSound?.('press');
  });
  button.onUp.connect(() => motion.to(button, { scale: 1.03 }, 70));
  button.onUpOut.connect(() => motion.to(button, { scale: 1 }, 70));

  button.onPress.connect(() => {
    button.enabled = false;
    onPress();
  });
  return button;
}

function createPauseButtonView(fill: string, width: number, height: number): Graphics {
  return new Graphics()
    .chamferRect(0, 0, width, height, 15).fill(bakeryInk.shadow)
    .chamferRect(1, 0, width - 2, height - 5, 14).fill('#d2b781')
    .chamferRect(4, 3, width - 8, height - 11, 12).fill(bakeryInk.olive)
    .chamferRect(7, 6, width - 14, height - 17, 9).fill('#ffcf79')
    .chamferRect(9, 9, width - 18, height - 22, 7).fill(fill)
    .rect(17, 8, width - 34, 1).fill('#ffe0a0');
}
