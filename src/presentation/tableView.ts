import { Application, Assets, type Texture } from 'pixi.js';
import bakeryCounterUrl from '../assets/pixel/bear-bakery-counter.png';
import menuHeroUrl from '../assets/pixel/bear-bakery-menu-hero.png';
import { loadBearBakerySettlementArt } from '../assets/pixel/bearBakerySettlementAtlas';
import { DESIGN_HEIGHT, DESIGN_WIDTH } from '../config/layout';
import { subscribeToLocaleChanges } from '../services/localization';
import { createCabinetView } from '../ui/cabinet/createCabinetView';
import type { CabinetCallbacks } from '../ui/cabinet/cabinetModel';
import { cabinetCopy } from './cabinetCopy';

const MAX_FRAMES_PER_SECOND = 60;

export async function createTable(root: HTMLElement, callbacks: CabinetCallbacks) {
  const [menuHero, bakeryCounter] = await Promise.all([
    Assets.load<Texture>({ src: menuHeroUrl, data: { scaleMode: 'nearest' } }),
    Assets.load<Texture>({ src: bakeryCounterUrl, data: { scaleMode: 'nearest' } }),
    loadBearBakerySettlementArt(),
  ]);
  root.innerHTML = '<main class="slot-pile-stage" data-geminants-role="game-stage"></main>';
  const stage = root.querySelector<HTMLElement>('.slot-pile-stage');
  if (!stage) throw new Error('Slot Pile stage could not be created.');
  const app = new Application();
  await app.init({ width: DESIGN_WIDTH, height: DESIGN_HEIGHT, preference: 'webgl', background: 0x21150f, antialias: false });
  app.ticker.maxFPS = MAX_FRAMES_PER_SECOND;
  const view = createCabinetView(cabinetCopy(), callbacks, menuHero, bakeryCounter);
  app.stage.addChild(view.nudgeHit, view.root);
  app.ticker.add((ticker) => view.updateAmbientLights(ticker.deltaMS));
  stage.append(app.canvas);
  app.canvas.setAttribute('role', 'application');
  const changeCopy = () => {
    const copy = cabinetCopy();
    view.setCopy(copy);
    app.canvas.setAttribute('aria-label', copy.title);
  };
  changeCopy();
  const unsubscribe = subscribeToLocaleChanges(changeCopy);
  return { app, view, destroy() {
    unsubscribe();
    app.destroy({ removeView: true }, { children: true });
    view.destroyTextures();
  } };
}
