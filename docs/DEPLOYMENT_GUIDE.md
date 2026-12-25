# FIRMSITE Deployment Guide (GitHub + Render Only)

FIRMSITE deploys as **one single Web Service on Render** — FastAPI serves both the API (`/api/...`) and the built frontend (`frontend/dist`, including the 3D scene and `/wasm/occt-import-js.wasm` STEP parser) on the same URL. No Netlify or separate frontend host is needed.

---

## Step 1 — Push Your Project to GitHub

Open PowerShell inside `c:\codepulse\codepulse\FIRMSITE_Hackathon_Starter` (the folder that contains `backend/`, `frontend/`, `render.yaml`, and `README.md`):

```powershell
cd c:\codepulse\codepulse\FIRMSITE_Hackathon_Starter
git init
git add .
git commit -m "Initial FIRMSITE AVISHKAAR Season-4 deploy"
git branch -M main
```

1. Go to [GitHub](https://github.com/new) and create a **new empty repository** (e.g., `firmsite-avishkaar`). Do **not** check "Add README".
2. Copy the repo URL GitHub gives you and push:

```powershell
git remote add origin https://github.com/<YOUR-USERNAME>/firmsite-avishkaar.git
git push -u origin main
```

> **Note:** Make sure `frontend/dist/` is included in the push (it is **not** ignored by `.gitignore`) so Render can serve the prebuilt dashboard and STEP WASM files immediately without needing Node.js on the server. Whenever you change files inside `frontend/src/`, run `npm run build` inside `frontend/` before committing and pushing again.

---

## Step 2 — Deploy on Render

1. Go to [Render](https://render.com) and sign in with **GitHub**.
2. Click **New + → Web Service**.
3. Select your `firmsite-avishkaar` repository.
4. Fill in these exact settings:
   - **Name:** `firmsite-avishkaar` (or any name you prefer)
   - **Language / Runtime:** `Python 3`
   - **Branch:** `main`
   - **Root Directory:** *(leave blank)*
   - **Build Command:**
     ```text
     pip install -r backend/requirements.txt
     ```
   - **Start Command:**
     ```text
     python -m uvicorn backend.main:app --host 0.0.0.0 --port $PORT
     ```
   - **Instance Type:** `Free`
   - **Health Check Path:** `/api/health`
5. *(Optional)* Under **Environment Variables**, add:
   - `PYTHON_VERSION` = `3.11.11`
   - *(You do **not** need `VITE_API_BASE` or `CORS_ORIGINS` because the frontend and backend share the exact same Render URL.)*
6. Click **Create Web Service** and wait ~1–2 minutes for the build to go **Live**.

---

## Step 3 — Verify Your Live App

Once Render prints your live URL (e.g., `https://firmsite-avishkaar.onrender.com`):
1. Open `https://<your-app>.onrender.com/api/health` → expect `{"status": "ok", ...}`.
2. Open `https://<your-app>.onrender.com/` → expect the full white FIRMSITE dashboard with `API CONNECTED`, the free-body lunar lander, all 6 regions, live slope tilt, Moon-gravity landing & bounce, post-landing safe/unsafe banner, and `.step` / `.glb` / `.obj` / `.stl` CAD upload.

---

## Updating Your Deployed Site Later

Whenever you edit code:
1. If you changed anything in `frontend/`, rebuild first:
   ```powershell
   cd frontend
   npm run build
   cd ..
   ```
2. Commit and push to GitHub:
   ```powershell
   git add .
   git commit -m "Update FIRMSITE"
   git push
   ```
Render automatically detects the push and redeploys!

> **Free-tier tip:** Render's free Web Service sleeps after ~15 minutes of inactivity and takes ~30–50 seconds to wake up on the first visit. Open your link 1 minute before presenting to the AVISHKAAR judges!
