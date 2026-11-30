import { Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import { ART_SCALE } from '../../assets/pixel/cabinetArt';
import { toCabinetPixels } from './cabinetGeometry';

export function label(x: number, y: number, size: number, fill: string, options: {
  weight?: 'normal' | 'bold' | '900';
  font?: string[];
  align?: 'left' | 'center';
  spacing?: number;
} = {}) {
  const text = new Text({
    text: '',
    style: {
      fontFamily: options.font ?? ['Trebuchet MS', 'Microsoft YaHei', 'sans-serif'],
      fontSize: toCabinetPixels(size),
      fill,
      fontWeight: options.weight ?? 'bold',
      align: options.align ?? 'center',
      letterSpacing: toCabinetPixels(options.spacing ?? 0),
      lineHeight: toCabinetPixels(size * 1.25),
    },
  });
  text.anchor.set(options.align === 'left' ? 0 : 0.5, 0.5);
  text.position.set(toCabinetPixels(x), toCabinetPixels(y));
  return text;
}

export function updateText(text: Text, value: string, maxWidth: number) {
  if (text.text === value) return;
  text.text = value;
  text.scale.set(1);
  if (text.width > toCabinetPixels(maxWidth)) text.scale.set(toCabinetPixels(maxWidth) / text.width);
}

export function artSprite(texture: Texture, x = 0, y = 0) {
  const sprite = new Sprite(texture);
  sprite.position.set(toCabinetPixels(x), toCabinetPixels(y));
  sprite.scale.set(ART_SCALE);
  return sprite;
}

export function clipped(parent: Container, x: number, y: number, width: number, height: number) {
  const content = new Container();
  const mask = new Graphics().rect(x, y, width, height).fill(0xffffff);
  parent.addChild(content, mask);
  content.mask = mask;
  return content;
}
