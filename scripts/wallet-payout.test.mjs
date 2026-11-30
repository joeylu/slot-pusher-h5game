import assert from 'node:assert/strict';
import test from 'node:test';
import { createWalletPayout, walletPackets } from '../src/presentation/walletPayout.ts';

test('wallet packets conserve every coin and increase from first to last', () => {
  assert.deepEqual(walletPackets(0), []);
  for (let amount = 1; amount <= 2500; amount++) {
    const packets = walletPackets(amount);
    assert.ok(packets.length <= Math.min(amount, 20));
    assert.ok(packets.every((packet, index) => packet >= 1 && packet >= (packets[index - 1] ?? 1)));
    assert.equal(packets.reduce((total, packet) => total + packet, 0), amount);
  }
});

test('payout waits for the tray and launch delay, then displays credits exactly on landing', () => {
  const wallet = createWalletPayout();
  const receipt = wallet.begin();
  const flights = [];
  const launch = (flight) => flights.push(flight);

  wallet.credit(receipt, 750);
  for (const drop of wallet.planDrops(receipt, 500)) wallet.land(receipt, drop);
  wallet.update(900, launch);
  assert.equal(flights.length, 0);
  assert.equal(wallet.trayAmount(), 500);
  assert.equal(wallet.outstanding(), 750);

  for (const drop of wallet.planDrops(receipt, 250)) wallet.land(receipt, drop);
  wallet.update(179, launch);
  assert.equal(flights.length, 0);
  wallet.update(1, launch);
  assert.equal(flights.length, 1);
  assert.deepEqual(flights[0].origin, { kind: 'tray', index: 19 });
  assert.equal(wallet.outstanding(), 750);
  wallet.update(1400, launch);
  assert.equal(flights.length, 20);
  assert.equal(wallet.trayAmount(), 0);
  let before = wallet.outstanding();
  const arrivalOrder = [flights.at(-1), ...flights.slice(0, -1)];
  for (const [index, flight] of arrivalOrder.entries()) {
    assert.equal(flight.arrive(), index === arrivalOrder.length - 1);
    assert.ok(wallet.outstanding() < before);
    before = wallet.outstanding();
  }
  assert.equal(wallet.outstanding(), 0);
  wallet.update(1, launch);
  assert.equal(wallet.pending(), false);
});

test('overlapping receipts stay in order and a zero credit discards its receipt', () => {
  const wallet = createWalletPayout();
  const first = wallet.begin(3);
  const empty = wallet.begin(1);
  const second = wallet.begin(2);
  wallet.credit(second, 2);
  wallet.credit(empty, 0);
  assert.equal(wallet.trayAmount(), 5);
  assert.equal(wallet.outstanding(), 2);
  wallet.update(900, () => assert.fail('the first receipt is still open'));
  assert.equal(wallet.pending(), true);

  const from = [];
  const launch = (flight) => {
    from.push([flight.total, flight.origin.index]);
    flight.arrive();
  };
  wallet.credit(first, 3);
  wallet.update(179, launch);
  assert.deepEqual(from, []);
  wallet.update(900, launch);
  assert.deepEqual(from, [[3, 2], [3, 1], [3, 0]]);
  assert.equal(wallet.outstanding(), 2);
  wallet.update(900, launch);
  assert.deepEqual(from, [[3, 2], [3, 1], [3, 0], [2, 1], [2, 0]]);
  assert.equal(wallet.outstanding(), 0);
  wallet.update(1, () => assert.fail('all credits have landed'));
  assert.equal(wallet.pending(), false);
});

test('out-of-order drops expose only the slots that have physically landed', () => {
  const wallet = createWalletPayout();
  const receipt = wallet.begin();
  const first = wallet.planDrops(receipt, 2);
  const second = wallet.planDrops(receipt, 2);
  const rest = wallet.planDrops(receipt, 110);
  assert.deepEqual(first.map((drop) => drop.slot), [0, 1]);
  assert.deepEqual(second.map((drop) => drop.slot), [2, 3]);
  assert.deepEqual(rest.at(-1), { slot: null, amount: 94 });

  wallet.land(receipt, second[1]);
  assert.equal(wallet.traySlots(), 1 << 3);
  assert.equal(wallet.trayAmount(), 1);
  wallet.land(receipt, first[0]);
  assert.equal(wallet.traySlots(), (1 << 3) | 1);
  for (const drop of [first[1], second[0], ...rest]) wallet.land(receipt, drop);
  assert.equal(wallet.traySlots(), (1 << 20) - 1);
  assert.equal(wallet.trayAmount(), 114);
});

test('Slot credit launches from winning cells without appearing in the tray', () => {
  const wallet = createWalletPayout();
  const cells = [{ x: 66, y: 100 }, { x: 180, y: 150 }, { x: 280, y: 220 }];
  const receipt = wallet.begin(0, { kind: 'slot', cells, waves: 3, coinLimit: 20 }, 290);
  const flights = [];
  const launch = (flight) => flights.push(flight);
  wallet.update(900, () => assert.fail('the Slot receipt is still open'));
  wallet.credit(receipt, 750);
  wallet.update(289, launch);
  assert.equal(flights.length, 0);
  wallet.update(1, launch);
  assert.deepEqual(flights[0].origin, { kind: 'slot', at: cells[0] });
  wallet.update(1700, launch);
  assert.equal(flights.length, 20);
  assert.equal(wallet.outstanding(), 750);
  flights.forEach((flight, index) => {
    assert.deepEqual(flight.origin, { kind: 'slot', at: cells[index % cells.length] });
    flight.arrive();
  });
  assert.equal(wallet.trayAmount(), 0);
  assert.equal(wallet.traySlots(), 0);
  assert.equal(wallet.outstanding(), 0);
  wallet.update(1, launch);
  assert.equal(wallet.pending(), false);
});

test('a short Slot animation still displays the full recorded payout', () => {
  const packets = walletPackets(90, 6);
  assert.equal(packets.length, 6);
  assert.equal(packets.reduce((total, packet) => total + packet, 0), 90);
});
