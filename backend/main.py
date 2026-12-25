import mimetypes
import os
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from .data_loader import load_regions, get_region
from .analysis import analyze_patch, summarize_region, DEFAULT_THRESHOLDS

# Ensure Windows/minimal Python containers serve WebAssembly with the proper MIME type.
mimetypes.add_type("application/wasm", ".wasm")


DEFAULT_CORS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
]


def _parse_cors_origins() -> list[str]:
    env_val = os.getenv("CORS_ORIGINS", "").strip()
    if not env_val:
        return DEFAULT_CORS
    if env_val == "*":
        return ["*"]
    origins = [origin.strip().rstrip("/") for origin in env_val.split(",") if origin.strip()]
    return origins or DEFAULT_CORS


app = FastAPI(
    title="FIRMSITE API",
    description=(
        "Student prototype API for synthetic lunar terrain screening, regional "
        "suitability summaries, and 3D landing demonstration inputs."
    ),
    version="0.2.0",
)

cors_origins = _parse_cors_origins()
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=(cors_origins != ["*"]),
    allow_methods=["*"],
    allow_headers=["*"],
)


class LanderConfig(BaseModel):
    mass_kg: float = Field(default=1000, gt=0, le=100000)
    leg_spread_m: float = Field(default=4.5, gt=0, le=100)
    cg_height_m: float = Field(default=1.2, gt=0, le=100)
    vertical_speed_m_s: float = Field(default=1.0, ge=0, le=100)
    horizontal_drift_m_s: float = Field(default=0.2, ge=0, le=100)


class ScreeningThresholds(BaseModel):
    max_slope_deg: float = Field(default=DEFAULT_THRESHOLDS["max_slope_deg"], gt=0, le=90)
    max_roughness: float = Field(default=DEFAULT_THRESHOLDS["max_roughness"], ge=0, le=10)
    min_margin_deg: float = Field(default=DEFAULT_THRESHOLDS["min_margin_deg"], ge=0, le=45)


class AnalyzeRequest(BaseModel):
    region: str = Field(min_length=1, max_length=100)
    patch_id: int = Field(ge=1)
    lander: LanderConfig
    thresholds: ScreeningThresholds | None = None


class RegionSummaryRequest(BaseModel):
    region: str = Field(min_length=1, max_length=100)
    lander: LanderConfig
    thresholds: ScreeningThresholds | None = None


@app.get("/api/health")
def health():
    regions = load_regions()
    return {
        "status": "ok",
        "service": "FIRMSITE API",
        "version": "0.2.0",
        "region_count": len(regions),
        "total_patches": sum(len(r["patches"]) for r in regions.values()),
        "data_type": "SYNTHETIC",
        "ml_model_status": "not_present_transparent_rule_screening_only",
    }


@app.get("/api/model-status")
def model_status():
    project_root = Path(__file__).resolve().parents[1]
    glb_dist = project_root / "frontend" / "dist" / "models" / "lander.glb"
    glb_pub = project_root / "frontend" / "public" / "models" / "lander.glb"
    exists = glb_dist.exists() or glb_pub.exists()
    return {"glb_available": exists, "url": "/models/lander.glb" if exists else None}


@app.get("/api/regions")
def regions():
    data = load_regions()
    return {
        "regions": [
            {
                "name": r["name"],
                "lat": r["lat"],
                "lon": r["lon"],
                "patch_count": len(r["patches"]),
                "data_type": r["data_type"],
                "schema": r.get("schema", "unknown"),
                "notes": r["notes"],
            }
            for r in data.values()
        ]
    }


@app.get("/api/bootstrap")
def bootstrap():
    data = load_regions()
    return {
        "regions": list(data.values()),
        "default_thresholds": DEFAULT_THRESHOLDS,
        "ml_notice": (
            "No trained ML model is included in this starter repository. "
            "Assessments use a transparent rule-based geometric screening model."
        ),
        "data_notice": (
            "All supplied CSV records (576 patches across 6 regions) are marked SYNTHETIC. "
            "These are demonstration inputs, not measured lunar terrain."
        ),
    }


@app.get("/api/patches/{region_name}")
def patches(region_name: str):
    try:
        return get_region(region_name)
    except KeyError:
        raise HTTPException(status_code=404, detail=f"Unknown region: {region_name}")


@app.post("/api/analyze")
def analyze(request: AnalyzeRequest):
    try:
        region = get_region(request.region)
    except KeyError:
        raise HTTPException(status_code=404, detail=f"Unknown region: {request.region}")
    patch = next((p for p in region["patches"] if p["id"] == request.patch_id), None)
    if patch is None:
        raise HTTPException(
            status_code=404,
            detail=f"Patch {request.patch_id} not found in region '{request.region}'",
        )
    thresholds = request.thresholds.model_dump() if request.thresholds else None
    try:
        assessment = analyze_patch(patch, request.lander.model_dump(), thresholds)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    return {
        "region": request.region,
        "patch_id": request.patch_id,
        "source_data_type": patch["data_type"],
        "patch": patch,
        "assessment": assessment,
    }


@app.post("/api/region-summary")
def region_summary(request: RegionSummaryRequest):
    try:
        region = get_region(request.region)
    except KeyError:
        raise HTTPException(status_code=404, detail=f"Unknown region: {request.region}")
    thresholds = request.thresholds.model_dump() if request.thresholds else None
    try:
        return summarize_region(region, request.lander.model_dump(), thresholds)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


# Serve the built Vite frontend from ../frontend/dist when present.
DIST = Path(__file__).resolve().parents[1] / "frontend" / "dist"
if DIST.exists():
    app.mount("/", StaticFiles(directory=DIST, html=True), name="frontend")
