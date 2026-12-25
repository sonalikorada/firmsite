# Fusion 360 → Blender → Three.js Export Guide

This guide explains how to bring your team's Fusion 360 lunar lander CAD model into FIRMSITE.

## 1. Prepare the assembly in Fusion 360
- Organize parts with clear names (recommended): `MainBody`, `UpperModule`, `Leg_FL`, `Leg_FR`, `Leg_RL`, `Leg_RR`, `Footpad_FL`, `Footpad_FR`, `Footpad_RL`, `Footpad_RR`.
- Keep all four footpads resting evenly on the same horizontal bottom plane.
- Check units (`m` or `cm` — note scale below).

## 2. Export from Fusion 360
- Use **File → Export** and choose **OBJ**, **FBX**, or **USDZ** (whichever your Fusion plan supports).
- Keep the mesh density reasonable (under ~50k–100k triangles so mobile browsers stay smooth).

## 3. Clean up & convert in Blender
1. Import the OBJ/FBX into Blender.
2. Confirm orientation: **+Y is UP** in glTF/Three.js (Blender's glTF exporter converts Blender's +Z up automatically when **+Y Up** is checked).
3. Center the lander horizontally over `(X=0, Z=0)` and place the bottom of the footpads at `Z=0` in Blender.
4. Check normals (`Face Orientation`) and remove unnecessary heavy materials/textures.
5. Export via **File → Export → glTF 2.0 (.glb)**:
   - Format: **glTF Binary (.glb)**
   - Include: **Selected Objects** (or visible mesh)
   - Transform: **+Y Up** checked
   - Recommended target real-world span: ~3.5–5 m wide (FIRMSITE also auto-scales the longest dimension to `3.6` scene units and clamps `min.y` to `0` automatically!).

## 4. Load into FIRMSITE
- **Direct browser upload (instant, no Blender needed):** Click **Upload / Preview CAD Model** (or drag-and-drop) on the dashboard to load **`.step` / `.stp`**, **`.glb`**, **`.gltf`**, **`.obj`**, or **`.stl`** directly!
  - `.step` / `.stp` files are parsed 100% locally in your browser using OpenCASCADE WebAssembly (`occt-import-js`, served from `/wasm/occt-import-js.wasm`). Large assemblies may take a few seconds to tessellate.
  - `.step` and `.stl` files from Fusion 360 are automatically rotated from Z-up to Three.js Y-up, auto-scaled to fit the landing pad, and grounded flush at `y = 0`.
- **Automatic loading on startup:** Copy your exported GLB file to:
  `frontend/public/models/lander.glb`
  Refresh the page — FIRMSITE automatically checks for `/models/lander.glb` (ignoring HTML SPA fallbacks on Netlify) and swaps out the procedural lander.
- **Fallback:** If no CAD file is present or a file fails to parse, FIRMSITE safely keeps the detailed procedural aerospace lander.

## 5. Animation note
Because FIRMSITE wraps the loaded GLB cleanly and aligns `box.min.y = 0`, the **descent, touchdown, visible damped bounce, replay, reset, and stabilization** animations all work automatically with your Fusion 360 model.
