import { FancyButton, ScrollBox, type SignalConnection } from '@pixi/ui';
import { Container, Graphics, Text } from 'pixi.js';
import { subscribeToLocaleChanges, translate } from '../../services/localization';

export type CabinetEffectsGroup = readonly [name: string, buttons: readonly (readonly [label: string, action: () => void])[]];

const PADDING = 14;
const MENU_WIDTH = 416;
const MENU_HEIGHT = 760;
const BUTTON_HEIGHT = 90;
const FONT_FAMILY = ['Trebuchet MS', 'Microsoft YaHei', 'sans-serif'];

export function createCabinetEffectsPreview(groups: readonly CabinetEffectsGroup[], canPlay: () => boolean) {
  const view = new Container({ label: 'cabinet effects preview', visible: false });
  const title = new Text({ style: { fill: '#fff0ce', fontFamily: FONT_FAMILY, fontSize: 38, fontWeight: '700' } });
  const toggle = new FancyButton({
    defaultView: buttonBackground(300, '#2e1b12'),
    hoverView: buttonBackground(300, '#603521'),
    text: title,
  });
  toggle.position.set(0, -BUTTON_HEIGHT);
  const list = new ScrollBox({
    width: MENU_WIDTH,
    height: MENU_HEIGHT,
    type: 'vertical',
    background: '#2e1b12',
    radius: 12,
    padding: PADDING,
    elementsMargin: 8,
    globalScroll: false,
  });
  list.position.set(0, -BUTTON_HEIGHT - MENU_HEIGHT - 8);
  list.visible = false;
  const bindings: SignalConnection[] = [toggle.onPress.connect(() => {
    if (canPlay()) list.visible = !list.visible;
  })];
  const updateTitle = () => {
    title.text = translate('game:slot.effectsPreview');
  };
  updateTitle();
  const unsubscribeTitle = subscribeToLocaleChanges(updateTitle);
  const items: Container[] = [];
  for (const [name, buttons] of groups) {
    items.push(new Text({ text: name, style: { fill: '#e7bd80', fontFamily: FONT_FAMILY, fontSize: 32, fontWeight: '700' } }));
    for (const [label, action] of buttons) {
      const button = new FancyButton({
        defaultView: buttonBackground(MENU_WIDTH - PADDING * 2, '#603521'),
        hoverView: buttonBackground(MENU_WIDTH - PADDING * 2, '#805331'),
        text: new Text({ text: label, style: { fill: '#fff0ce', fontFamily: FONT_FAMILY, fontSize: 36 } }),
      });
      bindings.push(button.onPress.connect(() => {
        if (!canPlay()) return;
        list.visible = false;
        action();
      }));
      items.push(button);
    }
  }
  list.addItems(items);
  view.addChild(list, toggle);
  return {
    view,
    setEnabled(enabled: boolean) {
      view.visible = enabled;
      if (!enabled) list.visible = false;
    },
    destroy() {
      unsubscribeTitle();
      for (const binding of bindings) binding.disconnect();
      list.removeItems();
      for (const item of items) item.destroy({ children: true });
      view.destroy({ children: true });
    },
  };
}

function buttonBackground(width: number, fill: string) {
  return new Graphics().roundRect(0, 0, width, BUTTON_HEIGHT, 12).fill(fill).stroke({ color: '#bb8549', width: 3 });
}
