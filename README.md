# Slot Pile

A standalone browser game built with TypeScript, Vite, PixiJS, and Rapier. This repository includes the source code, assets, and dependency manifests needed to build the game.

Vite requires Node.js 20.19 or later in the 20.x series, or Node.js 22.12 or later. The project was verified with Node.js 24. The tests and simulations import TypeScript source files directly, so use Node.js 24 for those commands.

```sh
npm ci
npm run dev
```

Run the type check, tests, and production preview before handing off a build.

```sh
npm run typecheck
npm test
npm run build
npm run preview
```

The production build is generated in `dist/`. Serve `dist/index.html` over HTTP. Returning to the menu lets the player continue during the same page session. Refreshing the page starts a new game.

## Source map

| Path | Responsibility |
| --- | --- |
| `src/main.ts`, `src/app/` | Browser startup, menu mounting, round lifecycle, and error pages. |
| `src/game/rules/` | Bets, reels, reserve rules, and payouts. |
| `src/game/physics/` | Pusher board layouts, Rapier simulation, action timing, and snapshots. |
| `src/game/session/` | Round state, frame updates, and restoration from an in-page checkpoint. The session owns the wallet balance and passes the final result to the settlement view. |
| `src/presentation/`, `src/ui/` | Pixi scenes, cabinet controls, effects, and overlays. UI actions are exposed through callbacks. |
| `src/services/` | Browser audio, scene preloading, and localization. |
| `src/config/`, `public/` | Project configuration and assets requested directly by the browser. |

`src/config/scenes.json` maps audio aliases to `public/arcade-audio/`. Localization settings and asset mappings live in `src/config/`, and the language data is in `public/geminants-preload/code-text/`. The particle runtime is included in `src/vendor/geminant-particles/` and uses the project’s PixiJS dependency.
