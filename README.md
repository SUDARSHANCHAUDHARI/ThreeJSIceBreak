# ThreeJSIceBreak

**Live demo:** https://icebreak.three.sudarshantechlabs.com

![License: MIT](https://img.shields.io/badge/license-MIT-green) ![three.js r170](https://img.shields.io/badge/three.js-r170-black) ![WebGL](https://img.shields.io/badge/platform-WebGL-blue)

> A snow-covered frozen lake that cracks where you tap, its broken pieces tipping, bobbing and floating in the dark water, rendered live with three.js.

ThreeJSIceBreak is a single-page WebGL piece. You stand on a real photographed frozen lake at dusk. Tapping the ice sends jagged cracks running out from the spot; the middle breaks free into pieces that tip, sink a little and float in the open water. It is for anyone who wants to break lake ice without getting wet.

## Screenshots

![ThreeJSIceBreak screenshot 1](screenshots/screenshot-1.jpg)
![ThreeJSIceBreak screenshot 2](screenshots/screenshot-2.jpg)
![ThreeJSIceBreak screenshot 3](screenshots/screenshot-3.jpg)
![ThreeJSIceBreak screenshot 4](screenshots/screenshot-4.jpg)
![ThreeJSIceBreak screenshot 5](screenshots/screenshot-5.jpg)

## Overview

The lake ice is 12 cm thick under 1.5 cm of snow. Ice is 917 kg/m³ and water 1000, so a loose piece floats 11.5 cm deep, its snowy top level with the unbroken ice. Each piece is a rigid body pushed up by the water it displaces. The light, the surroundings and the snow are real photos from Poly Haven. There is no model file, no npm install and no build step.

## Features

- A real place: Poly Haven's Winter Lake 01, a 360° photo taken on a snow-covered lake at dusk. Its HDR version lights the scene and fills every reflection, and a 4k photo of the same scene surrounds you, its ground laid flat as the lake.
- Photo-scanned snow on the ice (Poly Haven Snow 02: colour, normal and roughness maps). Water seeps into the cracks and darkens the snow along them.
- Tap the ice: cracks run out from the tap, slow enough to watch, joined by partial rings. Everything inside the outer ring breaks free; the cracks run on into the solid ice and sometimes fork.
- Loose pieces tip, bob and right themselves, and drift apart a little. The broken edge shows a band of snow over clear, faintly green-blue lake ice.
- Tap a floating piece to push it under; tap open water to splash and rock the nearby pieces.
- Open water from three.js's `Water`, reflecting the sky and the floating pieces, with soft shadows from the low sun.
- Drag to look around, scroll or pinch to zoom. Keyboard: Enter cracks the ice near the middle.
- A hamburger button opens the settings: a **Hole size** slider, **Water** (Calm or Breeze), and **Freeze it again**.
- Reduced-motion support: with `prefers-reduced-motion`, the cracks appear at once and the water stops moving.
- A plain message instead of a blank screen when WebGL is not available.

## Usage

Open the page through any static file server, not from the file system: it fetches its HDR light, the lake photo and the textures from the `textures/` folder:

```sh
git clone https://github.com/SUDARSHANCHAUDHARI/ThreeJSIceBreak.git
cd ThreeJSIceBreak
python3 -m http.server 8080
# open http://localhost:8080
```

Requirements: a current browser with WebGL 2 and an internet connection. three.js and the fonts load from a CDN.

## How It Works

- **Floating.** `stepPiece` treats each piece's outline points and its centre as columns. Each column feels the weight of the water it pushes aside (Archimedes), applied halfway down its wet part, and water drag damps the bobbing. A flat piece settles with `AREAL / RHO_WATER` of its height under water, which leaves its snowy top level with the unbroken ice.
- **Cracks.** `iceCrack` draws jagged spokes out from the tap, joined near it by partial jagged rings. Everything inside the outer ring becomes pieces built from those same lines, so every hole edge is a crack. The pieces tile the hole exactly.
- **Ice sheet.** One plane covers the 16 m square around the middle. Two canvases drive it: a mask (white for ice, black for holes, fading at the rim into the photo's own lake) and the crack lines, which a small `onBeforeCompile` patch uses to darken the snow and make it shinier where water seeps up.
- **Light and surroundings.** `textures/winter_lake_01_1k.hdr.b64.txt` is a 1k Radiance HDR stored as base64 text. The page fetches it, turns it back into bytes, and hands it to `RGBELoader` through a blob URL; it becomes `scene.environment`. The visible lake is `winter_lake_01_4k.jpg` on a `GroundedSkybox` whose ground sits just under the water, so open water shows through the holes. The shadow light and the water's sun glint point from `SUN`, the centre of the HDR's brightest 0.05% of pixels: the low sun behind cloud, 15° up (`checks/hdr-check.mjs` finds it).

## Tech Stack

- [three.js](https://threejs.org/) r170 with `OrbitControls`, `GroundedSkybox`, `RGBELoader` and `Water`, loaded as ES modules from jsDelivr through an import map
- `MeshStandardMaterial` with `onBeforeCompile`, `MeshPhysicalMaterial` for the broken edges, `ExtrudeGeometry`, canvas textures, soft shadow maps
- WebGL 2 and GLSL
- HTML and CSS, no framework and no build step
- Fonts: Instrument Serif and Geist Mono from Google Fonts
- From [Poly Haven](https://polyhaven.com/) (CC0): the [Winter Lake 01](https://polyhaven.com/a/winter_lake_01) HDRI (1k HDR for the light, 4k JPG for the surroundings) and [Snow 02](https://polyhaven.com/a/snow_02) colour (2k), normal and roughness (1k) maps
- Water normals: `waternormals.jpg` from the [three.js examples](https://github.com/mrdoob/three.js/tree/r170/examples/textures) (MIT)

## Deployment

Served by the shared **threejs-sites** Cloudflare Worker at
**https://icebreak.three.sudarshantechlabs.com**. A push to `main` does not deploy: after a change, redeploy from the `stl-edge` repo.

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Framework preset | None |
| Build command | (empty, there is no build) |
| Build output directory | `/` |

`_headers` adds the security headers. There is no `_redirects`: it is one page with no routes.

**Visit counter.** `functions/api/visits.js` is a Cloudflare Pages Function at `/api/visits` (GET reads, POST adds one). The page counts one visit per browser per day and shows the total in the bottom-right corner. The count is stored in the shared D1 database `sudarshantechlabs-visits`, bound to the Pages project as `DB`, in the row `icebreak`; the table creates itself. Without the binding, or on a local server, the counter simply stays hidden.

## License

MIT © 2026 Sudarshan Kishor Chaudhari (SudarshanTechLabs) — see [LICENSE](LICENSE). The photos and snow textures in `textures/` come from Poly Haven and are CC0 (public domain). `textures/waternormals.jpg` comes from the three.js repository and keeps its MIT license.

---

## About

I'm Sudarshan Kishor Chaudhari, a Senior Quality Engineer, Test Automation specialist, and AI systems builder based in Bangkok, Thailand.

I have 13+ years of experience in software quality engineering, working across SaaS, fintech, gaming, web, mobile, cloud, and digital signage platforms. My background combines hands-on test automation with QA leadership, test strategy, CI/CD, release quality, production investigation, and cross-platform validation.

Alongside my professional QA career, I run [SudarshanTechLabs](https://sudarshantechlabs.com/), my independent engineering and product lab where I design, build, test, and ship software across Android, web, AI, cybersecurity, developer tooling, and cross-platform applications.

### What I work on

- ⚙️ **Quality Engineering & Test Automation** — Playwright, Selenium, Cypress, Appium, API testing, automation frameworks, end-to-end testing, CI/CD, release gates, GitHub Actions, risk-based testing, and production validation
- 🤖 **AI Systems & Automation** — AI agents, multi-agent orchestration, MCP servers, AI-assisted QA, prompt tooling, developer workflows, automation systems, and Claude Code plugins
- 📱 **Mobile & Cross-Platform Applications** — Android applications built with Kotlin and Jetpack Compose, Google Play releases, automated build and publishing pipelines, and cross-platform development spanning iOS, web, Windows, and macOS
- 🌐 **Web Applications & Platforms** — Full-stack applications using Next.js, TypeScript, Firebase, Cloudflare, REST APIs, and modern web infrastructure
- 🛠️ **Developer Tooling & CLI Engineering** — Rust, Python, TypeScript, CLI utilities, multi-repository tooling, build automation, release tooling, and engineering productivity systems
- 🛡️ **Cybersecurity & Observability** — Threat detection, log analysis, security auditing, vulnerability assessment, monitoring, and security-focused developer tools
- 📺 **Digital Signage & Device Platforms** — Content validation, playback testing, device compatibility, production investigation, monitoring, and QA across diverse hardware and operating-system environments

My work sits at the intersection of quality engineering, automation, AI, and software development. I approach products with a QA mindset from the beginning: understanding failure modes, designing for testability, automating repetitive work, and building release confidence into the engineering process.

Through SudarshanTechLabs, I also build products and tools from idea to production, covering architecture, development, testing, CI/CD, release automation, monitoring, and ongoing maintenance.

🌐 [sudarshantechlabs.com](https://sudarshantechlabs.com/) · 💼 [LinkedIn](https://linkedin.com/in/sudarshan-chaudhari) · 🐙 [GitHub](https://github.com/SUDARSHANCHAUDHARI) · ✉️ [sunny.sudarshan@gmail.com](mailto:sunny.sudarshan@gmail.com)
