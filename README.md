# Slot Pile

这是一个使用 TypeScript、Vite、PixiJS 和 Rapier 的浏览器游戏。`h5game/` 包含源码、资源和依赖清单，可独立构建。

Vite 支持 Node.js 20.19 以上的 20.x 版本或 22.12 以上的版本。交接时建议用本次验收的 Node.js 24，测试和模拟脚本会直接导入 TypeScript 源文件。

```sh
npm ci
npm run dev
```

在交付前运行类型检查、行为测试和生产预览。

```sh
npm run typecheck
npm test
npm run build
npm run preview
```

生产文件位于 `dist/`，通过静态 HTTP 服务访问其中的 `index.html`。同一页面内回到菜单可以继续当前进度，刷新页面会开始新局。

## 从哪里接手

| 路径 | 职责 |
| --- | --- |
| `src/main.ts`、`src/app/` | 浏览器启动、菜单挂载、回合生命周期和错误页面。 |
| `src/game/rules/` | 下注、转轮、储备和派奖规则。 |
| `src/game/physics/` | 推币盘面、Rapier 仿真、动作时序和快照数据。 |
| `src/game/session/` | 局内状态、帧推进和从同页检查点恢复。钱包余额由会话持有，终局把最终值传给结算界面。 |
| `src/presentation/`、`src/ui/` | Pixi 场景、柜机控件、音画表现和弹层。界面通过回调发出操作。 |
| `src/services/` | 浏览器音频、场景预载和多语言服务。 |
| `src/config/`、`public/` | 游戏配置和由浏览器直接请求的资源。 |

`src/config/scenes.json` 将音频别名映射到 `public/arcade-audio/`。语言配置与资产清单在 `src/config/`，语言数据在 `public/geminants-preload/code-text/`。粒子运行时在 `src/vendor/geminant-particles/`，使用项目当前依赖的 PixiJS。
