# Ruin & Rebuild — Visual Edition

A browser-based 2D house construction and structural physics game with an optional WebGL 2 visual effects layer. The original pixel-art game and its controls remain available when WebGL 2 is unsupported.

## Run locally

Open `index.html` in a modern browser, or serve this directory using any static HTTP server. No build step or external assets are required. For example, with Python installed, run `python -m http.server 8000` in this directory and open `http://localhost:8000`.

## Visual settings

Open **Visuals** in the upper-left corner. Controls include

- Procedural displacement, roughness and ambient occlusion maps, plus clearcoat highlights
- A procedural environment sky and optional Radiance RGBE `.hdr` equirectangular sky loading
- Ground reflections with wetness and animated ripples
- Rain, splashes and drying surfaces, including during the existing lightning storm
- Animated atmospheric haze, light shafts and drifting particles
- Depth of field, colour grading and vignette
- Quality and effect-strength controls, with an option to disable the WebGL layer

The effects operate on the original 2D scene in screen space. Surface relief, ground reflections, fog and depth of field are approximations. The game does not contain a full 3D scene, geometric displacement or a physically based 3D renderer. An HDR sky file must use RLE RGBE scanlines with `-Y +X` orientation and be no larger than 4096 × 2048. Loaded files stay in the browser session.

## Playing

Use the tabs at the bottom to demolish, build, scoop and change the world. Use WASD or right-drag to pan, the mouse wheel to zoom, and the on-screen help button for more controls. Touch supports one-finger actions and two-finger panning and zooming.

## Files

- `index.html` contains the supplied game, its styles and simulation.
- `visuals.js` contains the WebGL renderer, procedural maps, HDR loader and visual controls.

The original game code and embedded assets were supplied by the project owner. Check the rights to any supplied assets before redistributing them. No third-party HDR images are bundled.
