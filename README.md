# BrickStrap

Client-side Roblox mod manager, FastFlags editor, real-time 3D shader studio, and Android APK / `.rbxlx` file patcher.

## Local Development

```bash
npm install
npm run dev
```

## Production Build

```bash
npm run build
```

The compiled static site is emitted to `dist/`.

## GitHub Actions

This repository includes `.github/workflows/build.yml`, which automatically installs dependencies, runs TypeScript type-checking (`npx tsc --noEmit`), and builds the production bundle on every push to `main`.
