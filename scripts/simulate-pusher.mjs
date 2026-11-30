import assert from 'node:assert/strict'
import { Container, Sprite, Texture } from 'pixi.js'
import { createCoinView } from '../src/presentation/coinView.ts'
import { Pusher } from '../src/game/physics/pusher.ts'
import { advancePusherTurn, landsAt, replayPusherTurn, settleAt } from '../src/game/physics/pusherTurn.ts'
import { CLOSE_MS, OPEN_MS } from '../src/game/session/roundTiming.ts'

const STEP_MS = 1000 / 60
const FRAME_DELTAS = [9, 38, 17, 26, 6, 31, 12]
const SEEDS = [2498640125, 1, 987654321, 0x5f1a8973]

function advanceTo(pusher, turn, elapsed) {
  const exits = []
  const landings = []
  for (let frame = 0; turn.elapsed < elapsed; frame++) {
    const dt = Math.min(FRAME_DELTAS[frame % FRAME_DELTAS.length], elapsed - turn.elapsed)
    const expected = turn.slots.slice(turn.landed).map((slot, index) =>
      pusher.landingPoint(slot, landsAt(turn.landed + index) - Math.max(turn.elapsed, OPEN_MS)))
    const updates = advancePusherTurn(pusher, turn, dt)
    assert.deepEqual(updates.landings, expected.slice(0, updates.landings.length))
    exits.push(...updates.exits)
    landings.push(...updates.landings)
  }
  return { exits, landings }
}

function saved(pusher) {
  return JSON.parse(JSON.stringify(pusher.snapshot()))
}

function startTurn(pusher, count) {
  const turn = { elapsed: 0, slots: pusher.planRelease(count), landed: 0, recovered: 0 }
  const anchor = pusher.canonicalizeTurnStart()
  return { turn, anchor }
}

function closeTo(actual, expected, tolerance = 1e-7) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} differs from ${expected}`)
}

const waveSummary = []
for (const seed of SEEDS) {
  const pusher = await Pusher.create(undefined, seed)
  try {
    const placedIds = new Set()
    let recovered = 0
    for (let wave = 0; wave < 4; wave++) {
      const initialIds = pusher.coins.map(({ id }) => id)
      assert.ok(pusher.canPlanRelease(20))
      const { turn } = startTurn(pusher, 20)
      const { exits, landings } = advanceTo(pusher, turn, settleAt(20) + CLOSE_MS)
      assert.equal(turn.landed, 20)
      assert.deepEqual(landings.map(({ id }) => id), turn.slots.map(({ id }) => id))
      for (const landing of landings) {
        assert.ok(!placedIds.has(landing.id))
        assert.ok(Math.abs(landing.x - 0.5) <= 0.1)
        assert.ok(landing.y >= pusher.geometry.releaseY && landing.y < 0.45)
        placedIds.add(landing.id)
      }
      const accounted = [...pusher.coins, ...exits].map(({ id }) => id).sort((a, b) => a - b)
      assert.deepEqual(accounted, [...initialIds, ...landings.map(({ id }) => id)].sort((a, b) => a - b))
      assert.equal(turn.recovered, exits.filter(({ kind }) => kind === 'player').length)
      assert.equal(pusher.snapshot().pending.length, 0)
      recovered += turn.recovered
    }
    assert.equal(placedIds.size, 80)
    assert.ok(recovered > 0)
    waveSummary.push({ seed, landings: placedIds.size, recovered, onBoard: pusher.coins.length })

    const movement = pusher.applyCoveredTurn()
    assert.equal(movement.before + movement.added - movement.removed, movement.after)
    assert.equal(movement.after, pusher.coins.length)
    assert.equal(Object.values(movement.regions).reduce((total, row) => total + row.removed, 0), movement.removed)
    assert.ok(pusher.canPlanRelease(20))
  } finally {
    pusher.destroy()
  }
}

for (const seed of SEEDS) {
  const live = await Pusher.create(undefined, seed)
  const { turn, anchor: originalAnchor } = startTurn(live, 20)
  const anchor = JSON.parse(JSON.stringify(originalAnchor))
  const pausedAt = landsAt(9) - 7
  const end = settleAt(20) + CLOSE_MS - 11
  advanceTo(live, turn, pausedAt)
  const resume = await Pusher.create(anchor)
  try {
    const replay = replayPusherTurn(resume, structuredClone(turn.slots), pausedAt)
    assert.deepEqual(replay, turn)
    assert.deepEqual(saved(resume).coins, saved(live).coins)
    const continued = advanceTo(live, turn, end)
    assert.deepEqual(advanceTo(resume, replay, end), continued)
    assert.deepEqual(replay, turn)
    assert.deepEqual(saved(resume).coins, saved(live).coins)
    const closed = await Pusher.create(anchor)
    try {
      assert.deepEqual(replayPusherTurn(closed, turn.slots, end), turn)
      assert.deepEqual(saved(closed).coins, saved(live).coins)
    } finally {
      closed.destroy()
    }
  } finally {
    live.destroy()
    resume.destroy()
  }
}

function board(coins, pending = []) {
  return { version: 1, phase: 0, remainderMs: 0, random: SEEDS[0],
    nextId: Math.max(0, ...coins.map(([id]) => id), ...pending.map(({ id }) => id)) + 1, pending, coins }
}

const bridged = Array.from({ length: 11 }, (_, index) => [index + 1, 1.66, 1.967 - (10 - index) * 0.132, 0, 0, 0, 0])
const source = { id: 12, x: 0.5, y: 0.57 / 2.08, drift: 0 }
const idle = await Pusher.create(board(bridged, [source]))
const active = await Pusher.create(board(bridged, [source]))
const covered = await Pusher.create(board(bridged, [source]))
try {
  assert.ok(active.insertCoin(source))
  assert.equal(active.insertCoin(source), false)
  assert.ok(covered.insertCoin(source))
  const visibleExits = []
  const hiddenExits = []
  for (let i = 0; i < 12; i++) {
    assert.deepEqual(idle.advance(STEP_MS), [])
    visibleExits.push(...active.advance(STEP_MS))
    hiddenExits.push(...covered.advance(STEP_MS, false))
  }
  assert.deepEqual(visibleExits.map(({ id, kind }) => ({ id, kind })), [{ id: 11, kind: 'player' }])
  assert.deepEqual(hiddenExits, visibleExits.map((exit) => ({ ...exit, kind: 'covered' })))
  assert.ok(active.coins.some(({ id }) => id === source.id))
  closeTo(visibleExits[0].y, active.geometry.frontY)
} finally {
  idle.destroy()
  active.destroy()
  covered.destroy()
}

const boundaryBoard = await Pusher.create(board([
  [1, 0.003, 1.965, -1, 1.2, 0.2, 0],
  [2, 3.306, 1.979, 1.3, 1.2, 0.3, 0],
  [3, 0.07, 1.2, -2, 0, 0, 0],
  [4, 3.312, 1.75, 1.3, 0, 0.4, 0],
]))
try {
  const exits = boundaryBoard.advance(STEP_MS)
  assert.deepEqual(exits.map(({ id, kind }) => [id, kind]), [[1, 'spill'], [2, 'player'], [4, 'spill']])
  assert.equal(exits[0].x, 0)
  assert.equal(exits[2].x, 1)
  closeTo(exits[1].y, boundaryBoard.geometry.frontY)
  for (let i = 0; i < 18; i++) assert.deepEqual(boundaryBoard.advance(STEP_MS), [])
  assert.ok(boundaryBoard.coins[0].x > 0)
} finally {
  boundaryBoard.destroy()
}

function testView() {
  const root = new Container()
  const coinLayer = new Container()
  const boardOverhangLayer = new Container()
  const fallingLayer = new Container()
  const trayDepositLayer = new Container()
  root.addChild(coinLayer, boardOverhangLayer, fallingLayer, trayDepositLayer)
  return {
    root, coinLayer, boardOverhangLayer, fallingLayer, trayDepositLayer, setPusher() {},
    textures: { coin: Texture.WHITE, coinEdge: Texture.EMPTY, trayCoin: Texture.WHITE },
    layout: { board: { x: 108, y: 897, width: 864, height: 660 }, mouth: { x: 540, y: 837 }, tray: { x: 540, y: 1590 } },
  }
}

function coinSprites(layer) {
  return layer.children.filter(child => child instanceof Sprite)
}

const spritePusher = await Pusher.create(board([]))
const landingView = testView()
try {
  const { turn } = startTurn(spritePusher, 1)
  turn.phase = 'pushing'
  const coinView = createCoinView(landingView, spritePusher, { matches: false })
  const beforeLanding = landsAt(0) - 0.001
  advanceTo(spritePusher, turn, beforeLanding)
  coinView.draw(turn)
  assert.equal(coinSprites(landingView.fallingLayer).length, 1)
  const [sprite] = coinSprites(landingView.fallingLayer)
  const prior = { x: sprite.x, y: sprite.y, rotation: sprite.rotation }
  const { landings } = advanceTo(spritePusher, turn, landsAt(0))
  coinView.draw(turn)
  assert.equal(coinSprites(landingView.coinLayer)[0], sprite)
  closeTo(sprite.x, prior.x, 0.001)
  closeTo(sprite.y, prior.y, 0.001)
  closeTo(sprite.rotation, prior.rotation, 0.001)
  assert.equal(landings[0].id, turn.slots[0].id)
} finally {
  spritePusher.destroy()
  landingView.root.destroy({ children: true })
}

const exitPusher = await Pusher.create(board([
  [11, 1.1, 1.973, 0, 1.1, 0.2, 0],
  [22, 3.312, 1.75, 1.3, 0, 0.4, 0],
]))
const exitView = testView()
try {
  const coinView = createCoinView(exitView, exitPusher, { matches: false })
  coinView.draw(null)
  const [frontSprite] = coinSprites(exitView.coinLayer)
  const [sideSprite] = coinSprites(exitView.boardOverhangLayer)
  assert.ok(frontSprite && sideSprite)
  const exits = exitPusher.advance(STEP_MS)
  const completed = []
  const origins = new Map(exits.map(exit => [exit.kind, coinView.queueExit(exit, () => completed.push(exit.kind))]))
  coinView.draw(null)
  assert.equal(coinSprites(exitView.coinLayer).length, 0)
  assert.equal(frontSprite.parent, exitView.fallingLayer)
  assert.equal(sideSprite.parent.parent, exitView.fallingLayer)
  assert.ok(sideSprite.parent.mask)
  const { board: pixels, tray } = exitView.layout
  closeTo(origins.get('player').y, pixels.y + exitPusher.geometry.frontY * pixels.height)
  closeTo(origins.get('spill').x, pixels.x + pixels.width)
  const initialFrontX = frontSprite.x
  const initialSideX = sideSprite.x
  coinView.animateExits(180)
  assert.ok(frontSprite.x > initialFrontX && frontSprite.x < tray.x)
  assert.ok(sideSprite.x > initialSideX)
  assert.ok(frontSprite.y < tray.y)
  coinView.animateExits(400)
  assert.ok(frontSprite.destroyed && sideSprite.destroyed)
  assert.deepEqual(completed.sort(), ['player', 'spill'])
} finally {
  exitPusher.destroy()
  exitView.root.destroy({ children: true })
}

console.table(waveSummary)
console.log('Verified landing and sprite identity, edge routing, contact, covered accounting, and replay parity.')
