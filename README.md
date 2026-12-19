# Nebula Gambit — 3D Browser Chess

Photorealistic browser 3D chess built with **Three.js (WebGL2)**, **chess.js**, **Stockfish 19 Lite Single-Threaded WASM**, and **PeerJS (WebRTC P2P)**. Ready for static hosting on **GitHub Pages** with zero backend and zero COOP/COEP headers required.

## Features
- **Photorealistic PBR 3D Scene:** Poly Haven tournament Staunton `chess_set` (2K PBR textures), `dining_table`, `dining_chair_02`, rigged seated opponent across the table (`CesiumMan.glb`), dual HDRI environments (`anniversary_lounge_1k.hdr` for Light theme, `billiard_hall_1k.hdr` for Dark theme), `ACESFilmicToneMapping`, `PCFSoftShadowMap`, MSAA `EffectComposer` + selective `UnrealBloomPass`.
- **Variant A Drag & Drop + Rigged 3D Hand:** Dragging previews a move via Raycaster (LMB on desktop, touch on mobile); dropping on an illegal square smoothly returns the piece; dropping on a legal square returns it to origin while a **17-bone CC0 `SkinnedMesh` 3D hand** enters the frame, grips the piece, moves it along an arc (removing captured pieces to side trays and moving **both** King and Rook on castling), releases, and exits frame.
- **Astra (3200 Elo):** Peak unrestricted Stockfish 19 engine with a swirling procedural **Galaxy Nebula shader** (3D fBm noise, twinkling stars, Fresnel rim glow, bloom), orbiting cosmic dust, and luminous starlight motion trail.
- **8 Coaches (400–3200 Elo):** Strict 3-tier Elo scaling:
  - `< 1320 Elo`: `Skill Level` + depth/movetime caps + calibrated MultiPV blunder probability (Mila 400, Artem 800, Sofia 1200)
  - `1320–3190 Elo`: `UCI_LimitStrength=true` + `UCI_Elo` (Marcus 1500, Elena 1850, Viktor 2200, GM Kai 2650)
  - `Max`: Unrestricted Stockfish 19 (Astra 3200)
- **Live Move Evaluation (Classification V2):** Dedicated analysis Stockfish Web Worker evaluates every move right after it is played with Elo-adjusted Expected Points, gentle thresholds for lower ratings, opening book detection (~110 ECO lines), **Brilliant!!**, **Great!**, **Best**, **Excellent**, **Good**, **Book**, **Tricky**, **Inaccuracy?!**, **Mistake?**, **Miss**, and **Blunder??**, plus end-of-game **Accuracy %**, interactive **SVG Evaluation Graph**, and **PGN copy/download**.
- **1×1 Online Multiplayer (WebRTC P2P + Multi-Broker Failover):** Room code and shareable `?room=CODE` invite link via **PeerJS** + parallel native **WebRTC** signaling and encrypted **WSS relay fallback** (`broker.emqx.io` + `broker.hivemq.com`) — keeps working even when `0.peerjs.com` is blocked or behind strict mobile NATs. Includes dual-side `chess.js` validation, clocks, draw offers, resign, rematch with color swap, live chat, and auto-reconnect state sync.
- **Themes, Localization & Audio:** Instant Light/Dark/System theme switching (UI + HDRI + lights + materials), RU/EN live toggle, procedural Web Audio API sound effects with volume/mute controls.

## Quick Start

```bash
npm install
npm run fetch-assets   # Downloads Stockfish 19 WASM, Poly Haven models/HDRIs, hand.glb, CesiumMan.glb into public/
npm run dev            # Local Vite dev server at http://localhost:5173
```

## Build & Verification

```bash
npm run typecheck      # Strict TypeScript check
npm run build          # Production static bundle in dist/ (base: './')
npm run preview        # Local preview at http://localhost:4173
npm run test:rules     # Chess rules, opening book, and Classification V2 test suite
npm run test:elo       # Real Stockfish 19 Elo-tier strength match benchmark
```

## Deployment on GitHub Pages

1. Ensure `npm run fetch-assets && npm run build` succeeds.
2. Push the repository to GitHub (or publish `dist/` via GitHub Actions `actions/upload-pages-artifact` + `actions/deploy-pages`).
3. Vite uses `base: './'`, so asset URLs and Stockfish worker paths resolve cleanly under both `https://<user>.github.io/<repo>/` and custom domains.

### Notes on COOP/COEP Headers & Multi-Threaded Stockfish
- **GitHub Pages** does not allow custom HTTP response headers, so `SharedArrayBuffer` (required by multi-threaded WASM) is disabled. This project ships **`stockfish-19-lite-single.js` / `.wasm`** (single-threaded, ~1.8 MB total), which runs natively without COOP/COEP headers.
- If you later deploy to a host that supports custom headers (Netlify, Cloudflare Pages, Vercel, Nginx) and want to swap in the multi-threaded `stockfish-19-lite.js` build, add:
  ```text
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Embedder-Policy: require-corp
  ```

## Controls
- **Desktop:** `LMB` drag/drop or click-to-move • `RMB` orbit camera • `Mouse Wheel` zoom
- **Mobile / Touch:** Single-finger tap/drag on your piece to move • Drag empty space to orbit • Two-finger pinch to zoom

## Licensing Notice
See [ASSETS_LICENSES.md](./ASSETS_LICENSES.md) for the complete list of third-party assets and licenses. **Important:** Stockfish 19 (`public/engine/stockfish-19-lite-single.*`) is distributed under **GPL-3.0**.
