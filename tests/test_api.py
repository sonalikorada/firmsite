"""Automated API & analysis tests for FIRMSITE backend.

Run from FIRMSITE_Hackathon_Starter root:
    pytest -v tests/test_api.py
Or without pytest:
    python tests/test_api.py
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from fastapi.testclient import TestClient  # noqa: E402
from backend.main import app  # noqa: E402

client = TestClient(app)


def test_health():
    r = client.get("/api/health")
    assert r.status_code == 200
    data = r.json()
    assert data["status"] == "ok"
    assert data["region_count"] == 6
    assert data["total_patches"] == 576
    assert data["data_type"] == "SYNTHETIC"


def test_regions():
    r = client.get("/api/regions")
    assert r.status_code == 200
    regions = r.json()["regions"]
    assert len(regions) == 6
    names = {reg["name"] for reg in regions}
    assert "Mons Mouton" in names
    assert "Mare Tranquillitatis" in names
    assert "Shiv Shakti Point" in names
    assert all(reg["patch_count"] == 96 for reg in regions)
    assert all(reg["data_type"] == "SYNTHETIC" for reg in regions)


def test_bootstrap():
    r = client.get("/api/bootstrap")
    assert r.status_code == 200
    data = r.json()
    assert len(data["regions"]) == 6
    assert "SYNTHETIC" in data["data_notice"]
    assert all(len(reg["patches"]) == 96 for reg in data["regions"])


def test_mons_mouton_schema_preserved():
    r = client.get("/api/patches/Mons%20Mouton")
    assert r.status_code == 200
    data = r.json()
    assert len(data["patches"]) == 96
    p0 = data["patches"][0]
    assert p0["roughness"] is None
    assert p0["crater"] is None
    assert p0["hazard_data_available"] is False
    assert "slope_uncertainty_deg" in p0
    assert "boulder_height_m" in p0
    assert "relative_elevation_m" in p0


def test_five_regions_schema_preserved():
    r = client.get("/api/patches/Mare%20Tranquillitatis")
    assert r.status_code == 200
    data = r.json()
    assert len(data["patches"]) == 96
    p0 = data["patches"][0]
    assert isinstance(p0["roughness"], float)
    assert isinstance(p0["boulder"], bool)
    assert isinstance(p0["crater"], bool)
    assert p0["hazard_data_available"] is True


def test_analyze_valid_patch():
    payload = {
        "region": "Mons Mouton",
        "patch_id": 1,
        "lander": {
            "mass_kg": 1000,
            "leg_spread_m": 4.5,
            "cg_height_m": 1.2,
            "vertical_speed_m_s": 1.0,
            "horizontal_drift_m_s": 0.2,
        },
    }
    r = client.post("/api/analyze", json=payload)
    assert r.status_code == 200
    data = r.json()
    a = data["assessment"]
    assert a["verdict"] in {"SCREENING-PASS", "CAUTION", "AVOID"}
    assert a["screening_only"] is True
    assert a["ml_model_used"] is False
    assert a["tip_over_limit_deg"] > 0
    assert len(a["reasons"]) >= 1
    assert len(a["limitations"]) >= 1


def test_analyze_hazard_is_avoid():
    payload = {
        "region": "Mare Tranquillitatis",
        "patch_id": 1,  # boulder=yes, crater=yes in synthetic CSV
        "lander": {
            "mass_kg": 1000,
            "leg_spread_m": 4.5,
            "cg_height_m": 1.2,
            "vertical_speed_m_s": 1.0,
            "horizontal_drift_m_s": 0.2,
        },
    }
    r = client.post("/api/analyze", json=payload)
    assert r.status_code == 200
    a = r.json()["assessment"]
    assert a["verdict"] == "AVOID"
    assert "boulder_flagged" in a["flags"]
    assert "crater_flagged" in a["flags"]


def test_region_summary():
    payload = {
        "region": "Mare Tranquillitatis",
        "lander": {
            "mass_kg": 1000,
            "leg_spread_m": 4.5,
            "cg_height_m": 1.2,
            "vertical_speed_m_s": 1.0,
            "horizontal_drift_m_s": 0.2,
        },
    }
    r = client.post("/api/region-summary", json=payload)
    assert r.status_code == 200
    data = r.json()
    assert data["patch_count"] == 96
    counts = data["counts"]
    assert counts["SCREENING-PASS"] + counts["CAUTION"] + counts["AVOID"] == 96
    assert len(data["patches"]) == 96
    assert len(data["slope_histogram"]) == 5


def test_invalid_inputs():
    assert client.get("/api/patches/UnknownRegion").status_code == 404
    bad_patch = client.post(
        "/api/analyze",
        json={
            "region": "Mons Mouton",
            "patch_id": 9999,
            "lander": {"mass_kg": 1000, "leg_spread_m": 4.5, "cg_height_m": 1.2},
        },
    )
    assert bad_patch.status_code == 404
    bad_mass = client.post(
        "/api/analyze",
        json={
            "region": "Mons Mouton",
            "patch_id": 1,
            "lander": {"mass_kg": -10, "leg_spread_m": 4.5, "cg_height_m": 1.2},
        },
    )
    assert bad_mass.status_code == 422


if __name__ == "__main__":
    tests = [
        test_health,
        test_regions,
        test_bootstrap,
        test_mons_mouton_schema_preserved,
        test_five_regions_schema_preserved,
        test_analyze_valid_patch,
        test_analyze_hazard_is_avoid,
        test_region_summary,
        test_invalid_inputs,
    ]
    for fn in tests:
        fn()
        print(f"PASS: {fn.__name__}")
    print(f"\nAll {len(tests)} backend tests passed.")
