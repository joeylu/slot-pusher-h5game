import { Container, Graphics, Sprite, Text } from 'pixi.js';
import { ART_SCALE, ink, pixelTexture } from '../../assets/pixel/cabinetArt';
import { createWordmarkTexture } from '../../assets/pixel/cabinetWordmark';

function drawBustSticker() {
  return pixelTexture('bear bakery warning stamp', 296, 112, (p) => {
    p.cut('#241610', 20, 24, 260, 67, 8);
    p.cut('#8d211d', 17, 20, 260, 67, 8);
    p.cut('#ed6e50', 20, 23, 254, 61, 6);
    p.cut('#ae3026', 24, 27, 246, 53, 4);
    p.rect('#ed9a73', 32, 29, 230, 2);
    p.rect('#7c261e', 32, 76, 230, 2);
    for (const x of [31, 249]) {
      p.rect('#ffce91', x, 37, 3, 8);
      p.rect('#f89568', x + 1, 65, 6, 3);
    }
  });
}

function createOfficerTexture() {
  return pixelTexture('bear bakery police bear', 67, 63, (p) => {
    const dark = '#201b22';
    const navy = '#28394a';
    p.rounded(dark, 4, 14, 16, 16, 7);
    p.rounded('#b96a3a', 6, 16, 12, 12, 5);
    p.rounded('#e8a56a', 9, 18, 8, 6, 3);
    p.cut(dark, 7, 42, 49, 21, 7);
    p.cut(navy, 9, 43, 45, 18, 5);
    p.poly('#51647a', [[13, 45], [25, 44], [28, 56], [13, 59]]);
    p.poly('#40566a', [[34, 44], [49, 46], [52, 59], [38, 58]]);
    p.cut('#8091a1', 28, 47, 10, 7, 2);
    p.cut('#d7a753', 41, 48, 7, 8, 2);
    p.rect('#ffe19b', 43, 50, 3, 2);

    p.rounded(dark, 9, 18, 45, 31, 11);
    p.rounded('#a85c36', 11, 20, 41, 27, 10);
    p.rounded('#d58c54', 12, 20, 38, 24, 9);
    p.rounded('#f1ba7f', 29, 33, 22, 12, 5);
    p.rect(dark, 20, 29, 5, 2);
    p.rect(dark, 34, 28, 8, 2);
    p.rect('#ffe6b3', 34, 30, 8, 5);
    p.rect(dark, 38, 30, 3, 5);
    p.rect(dark, 43, 35, 4, 3);
    p.rect('#6c3a28', 36, 40, 8, 2);

    p.cut(dark, 7, 1, 47, 20, 6);
    p.cut('#435a73', 9, 2, 43, 14, 5);
    p.rect('#6c8391', 17, 4, 26, 3);
    p.cut(navy, 9, 13, 48, 11, 4);
    p.rect('#cc9e59', 13, 14, 32, 2);
    p.cut('#7e4d2b', 25, 4, 11, 11, 2);
    p.cut('#f1be64', 26, 5, 9, 9, 2);
    p.rect('#fff1bd', 29, 7, 3, 4);
    p.rect('#fff1bd', 28, 8, 5, 2);

    p.cut(dark, 48, 43, 19, 13, 3);
    p.cut('#596473', 49, 44, 16, 10, 2);
    p.rect('#95a3a7', 51, 45, 10, 2);
    p.rect('#ffe3a0', 63, 46, 3, 6);
    p.rounded('#d99356', 47, 50, 13, 9, 3);
  });
}

export function createCaughtCabinetScene() {
  const view = new Container({ label: 'bear officer catches the chef', eventMode: 'none', visible: false });
  const scene = new Container({ eventMode: 'none' });
  scene.scale.set(ART_SCALE);
  const officerTexture = createOfficerTexture();
  const officer = new Sprite({ texture: officerTexture, anchor: 0.5, roundPixels: true });
  officer.scale.set(1.9);
  const beam = new Graphics({ eventMode: 'none' })
    .poly([0, -5, 150, -30, 150, 30, 0, 5]).fill({ color: '#ffdb96', alpha: 0.42 })
    .poly([0, -3, 150, -13, 150, 13, 0, 3]).fill({ color: '#fff3c8', alpha: 0.56 })
    .poly([0, -1, 150, -5, 150, 5, 0, 1]).fill({ color: '#fffdf1', alpha: 0.48 });
  const spot = new Graphics({ eventMode: 'none' })
    .ellipse(0, 0, 34, 20).fill({ color: '#fff0c4', alpha: 0.32 })
    .ellipse(0, 0, 27, 15).stroke({ color: '#fff7d5', width: 2, alpha: 0.93 });
  scene.addChild(beam, spot, officer);
  view.addChild(scene);

  function update(progress: number | undefined, still: boolean) {
    view.visible = progress !== undefined;
    if (progress === undefined) return;
    const phase = still ? 1 : progress;
    const entrance = Math.max(0, Math.min(1, (phase - 0.11) / 0.26));
    const eased = 1 - (1 - entrance) ** 3;
    const sweep = Math.max(0, Math.min(1, (phase - 0.24) / 0.28));
    const targetX = 223 - 28 * (1 - sweep) ** 2;
    const targetY = 328 + 72 * (1 - sweep) ** 2;
    officer.position.set(Math.round(-68 + 147 * eased), 355);
    const originX = officer.x + 60;
    const originY = officer.y + 33;
    beam.position.set(originX, originY);
    beam.rotation = Math.atan2(targetY - originY, targetX - originX);
    beam.scale.x = Math.hypot(targetX - originX, targetY - originY) / 150;
    beam.alpha = Math.min(1, Math.max(0, (entrance - 0.43) * 2));
    spot.position.set(Math.round(targetX), Math.round(targetY));
    spot.alpha = beam.alpha;
    return beam.alpha > 0 ? {
      from: { x: originX * ART_SCALE, y: originY * ART_SCALE },
      to: { x: targetX * ART_SCALE, y: targetY * ART_SCALE },
    } : undefined;
  }

  return { view, update, texture: officerTexture };
}

export function createBustedTicketFrame(width: number, height: number, tearY: number): Graphics {
  const paper = new Graphics({ label: 'shake incident ticket paper', eventMode: 'none' })
    .chamferRect(37, 36, width - 68, height - 60, 15).fill('#27130c')
    .chamferRect(32, 25, width - 64, height - 59, 15).fill('#652e23')
    .chamferRect(38, 31, width - 76, height - 71, 11).fill('#e9c894')
    .chamferRect(48, 41, width - 96, height - 91, 10).stroke({ color: '#b3614a', width: 3 })
    .rect(50, 45, width - 100, 13).fill('#953f35')
    .rect(50, 60, width - 100, 3).fill('#d39976');
  for (let x = 57; x < width - 58; x += 15) {
    paper.rect(x, tearY, 8, 2).fill('#aa715b');
  }
  for (const x of [38, width - 38]) {
    paper.circle(x, tearY + 1, 7).fill('#542824');
  }
  return paper;
}

export function createBustedTicketOfficer(): Sprite {
  const texture = createOfficerTexture();
  const badge = new Sprite({ texture, anchor: 0.5, label: 'citation officer' });
  badge.scale.set(1.54);
  badge.once('destroyed', () => texture.destroy(true));
  return badge;
}

export function createBustedTicketButton(tint: number): Graphics {
  return new Graphics({ label: 'copper ticket button', eventMode: 'none', tint })
    .chamferRect(0, 0, 218, 84, 14).fill('#894c37')
    .chamferRect(2, 2, 214, 77, 13).fill('#e49e77')
    .chamferRect(5, 6, 208, 70, 10).fill('#b76a4c')
    .chamferRect(7, 9, 204, 64, 8).fill('#b65e43')
    .rect(17, 7, 184, 2).fill('#f4bd94')
    .rect(18, 73, 182, 3).fill('#a05038');
}

export function createBustedResultStamp(label: string, width: number): Container {
  const stamp = new Container({ label: 'busted-result-stamp', eventMode: 'none' });
  const badgeTexture = drawBustSticker();
  const badge = new Sprite(badgeTexture);
  badge.anchor.set(0.5);
  stamp.addChild(badge);

  const wordmarkTexture = createWordmarkTexture(label, 175);
  const title = wordmarkTexture
    ? new Sprite(wordmarkTexture)
    : new Text({
      text: label,
      style: {
        fill: ink.cream,
        fontFamily: ['Trebuchet MS', 'Microsoft YaHei', 'sans-serif'],
        fontSize: 27,
        fontWeight: '900',
        stroke: { color: ink.redDark, width: 2 },
      },
    });
  title.anchor.set(0.5);
  title.position.set(0, -2);
  if (title.width > 172) title.scale.set(172 / title.width);
  stamp.addChild(title);
  stamp.scale.set(width / badgeTexture.width);

  stamp.once('destroyed', () => {
    badgeTexture.destroy(true);
    wordmarkTexture?.destroy(true);
  });
  return stamp;
}
