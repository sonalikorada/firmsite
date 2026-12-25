# FIRMSITE – AVISHKAAR Season-4 Prototype

A web-based lunar landing site screening platform and interactive 3D landing/bounce demonstration built with **FastAPI**, **Vite**, and **Three.js**.

## Key Features

- **Interactive 3D Lunar Environment (`frontend/src/scene3d.js`)**
  - Displaced lunar regolith terrain with procedural canvas textures, recessed impact craters, scattered grounded rocks, deep-space starfield, and distant Earth.
  - Detailed **procedural aerospace lunar lander** (octagonal gold MLI descent stage, propellant tanks, avionics louvers, main engine bell + animated descent plume, upper crew module with viewports, RCS thruster pods, twin solar wings, parabolic dish, navigation beacon, and **4 articulated telescopic landing legs with footpads**).
  - Full **5-stage landing & bounce animation**:
    1. `READY` — hovering above landing zone
    2. `DESCENDING` — controlled vertical descent with animated braking plume
    3. `TOUCHDOWN` — exact surface contact, dust ring + regolith dust particles, telescopic shock-absorber compression
    4. `BOUNCING` — **4 visible, progressively smaller ballistic rebounds** with damped pitch/roll wobble, shock recovery on each bounce, and zero ground penetration
    5. `STABILIZED` — settled cleanly on the lunar surface with all motion stopped
  - Controls: **Start Landing**, **Replay**, **Pause / Resume**, **Reset**, `OrbitControls` drag-to-rotate, scroll/pinch zoom, zoom buttons, and **Reset View**.
  - Live **Landing Telemetry** panel (altitude, velocity, movement state, phase, touchdown status, bounce count, stabilization) + live **Altitude vs. Time** chart.
- **Fusion 360 GLB Support**
  - Automatic loading from `frontend/public/models/lander.glb` (with SPA fallback detection) and a live **Upload / Preview Local GLB** button, falling back safely to the procedural lander.
  - See [docs/FUSION360_EXPORT.md](docs/FUSION360_EXPORT.md).
- **FastAPI Backend & Transparent Screening (`backend/`)**
  - Loads both supplied **SYNTHETIC** CSV datasets (6 regions, 576 patches total), preserving Mons Mouton's distinct schema without inventing missing crater or roughness values.
  - Endpoints: `GET /api/health`, `GET /api/model-status`, `GET /api/regions`, `GET /api/bootstrap`, `GET /api/patches/{region_name}`, `POST /api/analyze`, `POST /api/region-summary`.
  - Transparent rule-based classifications: `SCREENING-PASS`, `CAUTION`, `AVOID` with full reasons, hazard chips, and limitations.
  - Serves the built frontend (`frontend/dist`) directly on the same URL — ready for single-service **GitHub + Render** deployment.
- **Regional Data Explorer Dashboard**
  - Clickable 96-patch suitability heatmap (`SCREENING-PASS` / `CAUTION` / `AVOID`), regional summary KPIs, and live **Slope Distribution** histogram.

## Beginner-Friendly Project Map

| Path | Purpose |
| --- | --- |
| `backend/main.py` | FastAPI routes, request validation, CORS config, optional static frontend serving |
| `backend/data_loader.py` | Loads & caches both synthetic CSV datasets while preserving separate schemas |
| `backend/analysis.py` | Transparent static tip-over limit & hazard screening + regional summary stats |
| `backend/data/` | Supplied synthetic datasets (`five_regions_SYNTHETIC.csv`, `mons_mouton_SYNTHETIC.csv`) |
| `frontend/index.html` | Dashboard layout, controls, 3D viewport, telemetry cards, heatmap, GLB section |
| `frontend/src/style.css` | Dark space-research responsive styling (laptop & mobile) |
| `frontend/src/scene3d.js` | Three.js terrain, procedural lander, GLB loader, OrbitControls, 5-stage bounce animation |
| `frontend/src/main.js` | API client, UI event wiring, telemetry updates, altitude sparkline & slope histogram |
| `frontend/public/models/` | Drop your Fusion 360 export here as `lander.glb` |
| `tests/test_api.py` | Automated FastAPI endpoint & analysis validation tests |
| `docs/FUSION360_EXPORT.md` | Exact Fusion 360 → Blender → GLB instructions |
| `docs/DEPLOYMENT_GUIDE.md` | Step-by-step Render + Netlify deployment instructions |
| `docs/firmsite_original_backup.html` | Preserved backup of your original single-file HTML prototype |

## Run Locally (Two Terminals)

### Terminal 1 — FastAPI Backend

```powershell
py -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
python -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

Check: http://127.0.0.1:8000/api/health and http://127.0.0.1:8000/docs

### Terminal 2 — Vite Frontend

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 (copy `frontend/.env.example` to `frontend/.env` if your backend runs on a custom URL).

## Important Data, ML & Simulation Limitations

- **Synthetic Data Only:** All 576 CSV records across all 6 regions are explicitly marked `SYNTHETIC`. They are demonstration inputs, **not** measured lunar terrain.
- **No Fabricated ML Model:** This starter repository does **not** include a trained ML model. All verdicts come from transparent deterministic geometric rules (`atan((leg_spread/2) / cg_height)` vs. patch slope, plus stated hazard flags). No fake ML accuracy metrics are claimed.
- **Illustrative Visual Bounce:** The Three.js landing, telescopic leg compression, dust plume, and damped rebound bounce are scripted visual animations — **not** a validated NASA contact-dynamics solver, regolith mechanics model, or proof of real lunar landing safety.
- **Decorative 3D Terrain:** The craters and rocks around the landing pad are procedural visualization features, not positioned from real lunar DEM data.

## Future Improvements

1. Integrate the team's finished Fusion 360 `lander.glb` CAD model.
2. Generate 3D terrain meshes from verified lunar DEM datasets (e.g., LRO LOLA).
3. Add a separately validated real-data ML hazard classification pipeline with proper train/test splits and geographic cross-validation.
4. Upgrade the scripted bounce animation to a physically validated footpad contact-dynamics model.
5. Add exportable mission-screening PDF/CSV reports.

## Deployment

See [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md) for exact **GitHub + Render** single-service deployment instructions.
