# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

WeChat Mini Program (微信小程序) — a lottery/raffle app called "幸运大抽奖" (Lucky Lottery) with a Canvas 2D physics-based ball machine simulation. Project name in WeChat DevTools: `liquid-glass-lottery`, appid: `wxb4753fc956a5467d`.

## Tech Stack

- **Platform**: WeChat Mini Program (native, no framework like Taro/uni-app)
- **Language**: JavaScript (ES6+), WXML, WXSS
- **Canvas**: Canvas 2D API (not the old `wx.createCanvas`)
- **Data**: WeChat Cloud Development (`wx.cloud`) with cloud database (env: `cloud1-d1g97i8u6c9e8d3bb`)
- **Lib version**: 3.15.2

## Commands

This project is opened and built in **WeChat DevTools** (微信开发者工具). There is no npm build step — files are compiled by DevTools directly.

- Open project in WeChat DevTools pointing to this directory
- DevTools auto-compiles and hot-reloads on file save

## Architecture

### Pages (tab bar navigation)

| Tab | Path | Purpose |
|-----|------|---------|
| 抽奖 | `pages/lottery/index` | Main lottery machine — start/stop spinning, reveal result |
| 设置 | `pages/settings/index` | CRUD ball configs (number, color, prize text), max 20 balls |
| 我的 | `pages/mine/index` | User profile (avatar/nickname auth) + lottery history |

### Components

- **`components/lottery-machine`** — The core physics engine. A `Ball` class handles velocity, collision, wall bounce inside a dome. Animation phases: `idle → rolling → slowing → dropping → done`. Exposes public API: `startSpin()`, `stopSpin()`, `reset()`. Fires `balldrop` event with selected ball data.
- **`components/result-modal`** — Prize reveal overlay. Receives `visible` (Boolean) and `ball` (Object) via properties.

### Data Flow

1. `app.js` initializes cloud, loads user profile, migrates legacy local data
2. `pages/settings` reads/writes groups/balls via `utils/storage.js`
3. `pages/lottery` reads balls on `onShow`, passes to `lottery-machine` component, writes to history on reveal
4. `pages/mine` shows user profile (avatar/nickname) and lottery history per user

### Storage Layer (`utils/storage.js`)

All persistence uses WeChat Cloud Development database (async/await):
- **`groups` collection** — single doc per user: `{ groups: [...], autoReveal, updatedAt }`
- **`history` collection** — one doc per record: `{ ball: { number, color, prize }, time }` (capped at 100, scoped by `_openid`)
- **`users` collection** — one doc per user: `{ nickName, avatarUrl, createdAt }`

`defaultBalls` is defined in `utils/storage.js`.

## Key Conventions

- Chinese UI text throughout (buttons, toasts, prize names)
- Ball colors are hex strings; `lighten()` utility in both lottery-machine and result-modal for color manipulation
- Component JSON configs use `"component": true` for custom components
- Pages that need components declare them in their own `index.json` via `usingComponents`
