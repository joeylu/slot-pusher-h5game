const MAX_FLYING_COINS = 20;
type Position = Readonly<{ x: number; y: number }>;
type PayoutSource = { kind: 'tray' } | { kind: 'slot'; cells: readonly Position[]; waves: number; coinLimit: number };

export type TrayDrop = { slot: number | null; amount: number };
type FlightOrigin = { kind: 'tray'; index: number } | { kind: 'slot'; at: Position };

export function walletPackets(amount: number, coinLimit = MAX_FLYING_COINS): number[] {
  if (amount <= 0) return [];
  const count = Math.min(amount, coinLimit, Math.ceil(2 * Math.sqrt(amount)));
  const extra = amount - count;
  const weight = count * (count + 1);
  const packets = Array.from({ length: count }, (_, index) => {
    const order = index + 1;
    return 1 + Math.floor(extra * order * (order + 1) / weight)
      - Math.floor(extra * index * order / weight);
  });
  return packets.sort((a, b) => a - b);
}

export type PayoutReceipt = {
  source: PayoutSource;
  amount: number;
  collected: number;
  reservedSlots: number;
  landedSlots: number;
  launched: number;
  outstanding: number;
  packets: number[];
  next: number;
  untilLaunch: number;
};

export function createWalletPayout() {
  const receipts: PayoutReceipt[] = [];

  function begin(collected = 0, source: PayoutSource = { kind: 'tray' }, untilLaunch = 180): PayoutReceipt {
    const reservedSlots = Math.min(collected, MAX_FLYING_COINS);
    const receipt: PayoutReceipt = {
      source, amount: 0, collected, reservedSlots, landedSlots: (1 << reservedSlots) - 1,
      launched: 0, outstanding: 0, packets: [], next: 0, untilLaunch,
    };
    receipts.push(receipt);
    return receipt;
  }

  function planDrops(receipt: PayoutReceipt, amount: number): TrayDrop[] {
    if (amount <= 0) return [];
    const count = Math.min(amount, MAX_FLYING_COINS - receipt.reservedSlots);
    const first = receipt.reservedSlots;
    receipt.reservedSlots += count;
    const drops: TrayDrop[] = Array.from({ length: count }, (_, index) => ({ slot: first + index, amount: 1 }));
    if (amount > count) drops.push({ slot: null, amount: amount - count });
    return drops;
  }

  function land(receipt: PayoutReceipt, drop: TrayDrop) {
    receipt.collected += drop.amount;
    if (drop.slot !== null) receipt.landedSlots |= 1 << drop.slot;
  }

  function credit(receipt: PayoutReceipt, amount: number) {
    if (amount <= 0) {
      const index = receipts.indexOf(receipt);
      if (index >= 0) receipts.splice(index, 1);
      return;
    }
    receipt.amount = amount;
    receipt.outstanding = amount;
    receipt.packets = walletPackets(amount, receipt.source.kind === 'slot' ? receipt.source.coinLimit : MAX_FLYING_COINS);
  }

  function trayAmount(): number {
    return receipts.reduce((sum, receipt) => sum + Math.max(0, receipt.collected - receipt.launched), 0);
  }

  function traySlots(): number {
    return receipts.reduce((slots, receipt) => slots | receipt.landedSlots, 0);
  }

  function outstanding(): number {
    return receipts.reduce((sum, receipt) => sum + receipt.outstanding, 0);
  }

  function update(ms: number, launch: (flight: {
    index: number; origin: FlightOrigin; total: number; count: number; receipt: PayoutReceipt; arrive(): boolean;
  }) => void) {
    while (receipts[0] && receipts[0].amount > 0 && receipts[0].outstanding === 0) receipts.shift();
    const receipt = receipts[0];
    if (!receipt || receipt.amount <= 0 || receipt.next >= receipt.packets.length) return;
    const { source, amount: total } = receipt;
    if (source.kind === 'tray' && receipt.collected < total) return;
    receipt.untilLaunch -= ms;
    while (receipt.untilLaunch <= 0 && receipt.next < receipt.packets.length) {
      const index = receipt.next++;
      const amount = receipt.packets[index];
      const count = receipt.packets.length;
      receipt.launched += amount;
      receipt.untilLaunch += 72 - 54 * index / Math.max(1, count - 1);
      let origin: FlightOrigin;
      if (source.kind === 'slot') {
        origin = { kind: 'slot', at: source.cells[index % source.cells.length] };
        if (index + 1 < count && Math.floor(index * source.waves / count) < Math.floor((index + 1) * source.waves / count)) {
          receipt.untilLaunch += 105;
        }
      } else {
        origin = { kind: 'tray', index: Math.max(0, 31 - Math.clz32(receipt.landedSlots)) };
        const remaining = total - receipt.launched;
        const visible = Math.min(remaining, MAX_FLYING_COINS - receipt.next);
        receipt.landedSlots &= (1 << visible) - 1;
      }
      launch({
        index, origin, total, count, receipt,
        arrive() {
          receipt.outstanding -= amount;
          return receipt.outstanding === 0;
        },
      });
    }
  }

  return { begin, planDrops, land, credit, update, trayAmount, traySlots, outstanding, pending: () => receipts.length > 0 };
}
