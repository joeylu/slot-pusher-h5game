import { Assets, Rectangle, Texture } from 'pixi.js';
import settlementAtlasUrl from './bear-bakery-settlement.png';

const regions = {
  header: [0, 0, 605, 96],
  footer: [0, 96, 605, 45],
  counter: [0, 141, 525, 113],
  leftRail: [0, 254, 42, 397],
  rightRail: [42, 254, 42, 397],
  busted: [84, 254, 480, 119],
  amberButton: [84, 373, 350, 84],
  copperButton: [84, 457, 218, 84],
  coin: [305, 457, 48, 51],
} satisfies Record<string, [number, number, number, number]>;

export type SettlementArt = { [Part in keyof typeof regions]: Texture };
let art: SettlementArt | undefined;

export async function loadBearBakerySettlementArt(): Promise<void> {
  if (art) return;
  const atlas = await Assets.load<Texture>({ src: settlementAtlasUrl, data: { scaleMode: 'nearest' } });
  if (art) return;
  art = Object.fromEntries(Object.entries(regions).map(([label, bounds]) => [
    label, new Texture({ source: atlas.source, frame: new Rectangle(...bounds), label: 'bakery settlement ' + label }),
  ])) as SettlementArt;
}

export function getBearBakerySettlementArt(): SettlementArt {
  if (!art) throw new Error('Bear Bakery settlement art must be loaded before constructing panels.');
  return art;
}
