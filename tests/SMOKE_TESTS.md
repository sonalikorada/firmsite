# Smoke & Automated Tests

## 1. Automated Backend Tests

With the virtual environment activated:

```powershell
python tests/test_api.py
```

Tests covered:
- `GET /api/health` (`status: ok`, 6 regions, 576 synthetic patches)
- `GET /api/regions` (6 regions, 96 patches each, all marked `SYNTHETIC`)
- `GET /api/bootstrap` (all regions + patches + data notice)
- `GET /api/patches/Mons%20Mouton` (preserves Mons-specific schema; `roughness` & `crater` are `null`)
- `GET /api/patches/Mare%20Tranquillitatis` (five-region schema with `roughness`, `boulder`, `crater`)
- `POST /api/analyze` (valid screening classification, reasons, limitations, `ml_model_used: false`)
- `POST /api/analyze` hazard patch (`AVOID` with `boulder_flagged` / `crater_flagged`)
- `POST /api/region-summary` (counts sum to 96, 5-bin slope histogram)
- Invalid input handling (404 unknown region, 404 unknown patch, 422 negative mass)

## 2. Frontend Build & Interactive Verification

```powershell
cd frontend
npm run build
```

Then open the app (`http://localhost:5173` in dev mode, or `http://127.0.0.1:8000` when served from FastAPI after `npm run build`) and verify:
1. All 6 regions and 96 patches load; Mons Mouton shows `not supplied` for roughness and crater labels.
2. Patch suitability heatmap (96 clickable cells) and slope histogram render and update.
3. 3D lunar lander renders cleanly above cratered lunar terrain with Earth and stars in the background.
4. Drag-to-rotate, scroll-to-zoom, `+`/`-`, and `Reset View` camera controls work smoothly.
5. Clicking **Start Landing** plays: `READY` → `DESCENDING` → `TOUCHDOWN` → `BOUNCING` (4 progressively smaller rebounds with shock-absorber compression and dust puffs) → `STABILIZED`.
6. Footpads never pass through the lunar surface.
7. Clicking **Pause / Resume**, **Replay**, and **Reset** works cleanly even mid-animation.
8. Live telemetry and Altitude vs. Time chart update throughout descent, bounce, and stabilization.
9. Uploading a local `.glb` via **Upload / Preview Local GLB** swaps the model cleanly, and **Use Procedural Lander** restores the built-in aerospace model.
