import { ART_HEIGHT } from '../../assets/pixel/cabinetArt';
import type { SlotWinFrame, SlotWinGrade } from '../../presentation/arcadeEffects';

const railWidth = 336;
const perimeter = 2 * (railWidth + ART_HEIGHT);
const clamp = (value: number) => Math.max(0, Math.min(1, value));
export const OUTER_LAMP_BOOST = 3;

export function cabinetLampLocation(x: number, y: number) {
  const circuit = y >= ART_HEIGHT ? railWidth + ART_HEIGHT + 348 - x
    : x >= 340 ? railWidth + y
      : x <= 20 ? perimeter - y : x - 12;
  return { circuit, row: y, badge: y === 62 };
}

interface CabinetLampCue {
  win?: SlotWinFrame;
  trayAge: number;
  jackpotArrival: number;
  still: boolean;
}

function tail(age: number, end: number, fade: number) {
  return age < 0 ? 0 : clamp((end - age) / fade);
}

const shelfDuration = { small: 1400, medium: 2000, big: 2800, jackpot: 2800 } as const;

function shelfHold(age: number, start: number, end: number, fade: number, still: boolean) {
  if (age < start || age >= end) return 0;
  return clamp((end - age) / fade) * (still ? 0.84 : clamp((age - start) / 105));
}

export function shelfPastryCue(grade: SlotWinGrade, age: number, bay: number, match: number, still: boolean) {
  if (grade === 'small' && match < 0) return { light: 0, lift: 0, scale: 1 };
  const end = shelfDuration[grade];
  const major = grade === 'big' || grade === 'jackpot';
  const start = still ? 0 : grade === 'small' ? match * 92 : bay * (major ? 156 : 214);
  const local = age - start;
  const light = shelfHold(age, start, end, 470, still);
  const jump = still ? 0 : Math.sin(Math.PI * clamp(local / (major ? 465 : 410)));
  const lift = Math.round(jump * (major ? 10 : 8));
  return { light, lift, scale: 1 + jump * (major ? 0.19 : 0.14) };
}

export function shelfGlassCue(grade: SlotWinGrade, age: number, still: boolean) {
  if (grade !== 'big' && grade !== 'jackpot') return { gold: 0, sweep: 0, progress: 0 };
  const gold = shelfHold(age, 0, shelfDuration[grade], 570, still);
  const first = (age - 180) / 640;
  const second = (age - 1080) / 780;
  const returnPass = first >= 1;
  const progress = clamp(returnPass ? second : first);
  const sweep = !still && progress > 0 && progress < 1 ? Math.sin(progress * Math.PI) * gold : 0;
  return { gold, sweep, progress: returnPass ? 1 - progress : progress };
}

export function shelfTrimCue(trayAge: number, prizeAge: number, premiumPrizeAge: number, still: boolean) {
  return {
    tray: 0.86 * shelfHold(trayAge, 0, 1330, 450, still),
    prize: Math.max(shelfHold(prizeAge, 0, 1600, 500, still), shelfHold(premiumPrizeAge, 0, 2160, 620, still)),
  };
}

function band(head: number, position: number, width: number) {
  return clamp(1 - Math.abs(head - position) / width);
}

interface OuterCabinetLampCue {
  win?: { grade: SlotWinGrade; age: number };
  trayAge: number;
  prizeAge: number;
  majorRewardAge: number;
  jackpotArrivalAge: number;
  still: boolean;
}

const mediumReward = { duration: 2400, rotation: 1450, brightness: 0.68, laps: 1 };
const normalPrize = { ...mediumReward, duration: 2200 };
const bigReward = { duration: 3300, rotation: 2400, brightness: 0.79, laps: 3 };
const jackpotDuration = 4300;
const jackpotArrivalDuration = 3600;

function outerFlash(age: number, duration: number, brightness: number) {
  return brightness * tail(age, duration, duration * 0.68);
}

function chaseBand(laps: number, circuit: number) {
  const head = (laps * perimeter) % perimeter;
  const distance = Math.abs(head - circuit);
  return clamp(1 - Math.min(distance, perimeter - distance) / 290);
}

function outerChase(age: number, profile: typeof mediumReward, circuit: number, still: boolean) {
  const { brightness, rotation, laps } = profile;
  if (still || age >= rotation) return brightness;
  const opening = tail(age, 180, 180);
  const settle = 1 - tail(age, rotation, 120);
  const base = 0.27 + 0.73 * Math.max(opening, settle);
  return brightness * Math.max(base, chaseBand(age / rotation * laps, circuit));
}

function outerJackpot(age: number, circuit: number, still: boolean) {
  if (still) return 1;
  const opening = tail(age, 180, 180);
  const flicker = 0.60 + 0.40 * Math.cos(age / 240 * 2 * Math.PI);
  const sweep = chaseBand(age / 680, circuit);
  return Math.max(0.21 + 0.79 * opening, flicker * sweep);
}

function active(age: number, duration: number) {
  return age >= 0 && age < duration;
}

export function outerCabinetLampPower(lamp: ReturnType<typeof cabinetLampLocation>, cue: OuterCabinetLampCue) {
  const { win, still } = cue;
  const jackpotAge = win?.grade === 'jackpot' ? win.age : Infinity;
  const bigAge = Math.min(win?.grade === 'big' ? win.age : Infinity, cue.majorRewardAge);
  const mediumAge = win?.grade === 'medium' ? win.age : Infinity;
  const { circuit } = lamp;
  const scale = OUTER_LAMP_BOOST * (still ? 0.68 : 1);
  if (active(cue.jackpotArrivalAge, jackpotArrivalDuration)) return scale * outerJackpot(cue.jackpotArrivalAge, circuit, still);
  if (active(jackpotAge, jackpotDuration)) return scale * outerJackpot(jackpotAge, circuit, still);
  if (active(bigAge, bigReward.duration)) return scale * outerChase(bigAge, bigReward, circuit, still);
  if (active(cue.prizeAge, normalPrize.duration) && cue.prizeAge <= mediumAge) {
    return scale * outerChase(cue.prizeAge, normalPrize, circuit, still);
  }
  if (active(mediumAge, mediumReward.duration)) return scale * outerChase(mediumAge, mediumReward, circuit, still);
  const small = win?.grade === 'small' ? outerFlash(win.age, 1300, 0.56) : 0;
  return scale * Math.max(small, outerFlash(cue.trayAge, 1100, 0.44));
}

export function policeLampPower(progress: number, still: boolean) {
  if (still) return { red: 0.72, blue: 0.72 };
  const cycles = 10;
  const wave = Math.cos(clamp(progress) * cycles * 2 * Math.PI);
  const pulse = wave * Math.abs(wave) * 0.35;
  return { red: 0.62 + pulse, blue: 0.62 - pulse };
}

export function cabinetLampPower(lamp: ReturnType<typeof cabinetLampLocation>, cue: CabinetLampCue) {
  const { win, trayAge, jackpotArrival, still } = cue;
  const tray = tail(trayAge, 690, 130);
  const age = win?.age ?? Infinity;
  const slot = tail(age, win?.grade === 'jackpot' ? 1320 : 910, 170);
  if (still) return 0.62 * Math.max(slot, tray, jackpotArrival);

  const trayHead = 650 - Math.min(620, trayAge * 1.14);
  const trayWave = tray ? band(trayHead, lamp.row, 131) * tray : 0;
  let slotWave = 0;
  if (slot) {
    if (win?.grade === 'jackpot') {
      const head = perimeter * clamp((age - 45) / 1060);
      const distance = Math.abs(head - lamp.circuit);
      const sweep = clamp(1 - Math.min(distance, perimeter - distance) / 210);
      slotWave = Math.max(0.8 * tail(age, 142, 115), sweep * slot);
    } else if (win?.grade === 'small') {
      slotWave = lamp.badge ? 0.96 * tail(age, 430, 190) : 0;
    } else {
      const head = Math.min(650, age * 0.84 + 20);
      const weight = win?.grade === 'big' ? 1 : 0.91;
      slotWave = Math.max(band(head, lamp.row, 135) * slot, (lamp.badge ? 0.84 : 0.1) * tail(age, 165, 105)) * weight;
    }
  }
  const encore = jackpotArrival > 0 ? clamp((jackpotArrival - 0.27) / 0.66) : 0;
  return Math.max(trayWave, slotWave, encore);
}
