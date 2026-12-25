from pathlib import Path
from functools import lru_cache
import pandas as pd

DATA_DIR = Path(__file__).parent / "data"
FIVE_FILE = DATA_DIR / "five_regions_SYNTHETIC.csv"
MONS_FILE = DATA_DIR / "mons_mouton_SYNTHETIC.csv"

REGION_META = {
    "Mare Tranquillitatis": {"lat": 8.5, "lon": 31.4},
    "Oceanus Procellarum": {"lat": 18.4, "lon": -57.4},
    "Lunar South Pole": {"lat": -89.0, "lon": 0.0},
    "Mare Imbrium": {"lat": 32.8, "lon": -15.6},
    "Shiv Shakti Point": {"lat": -69.37, "lon": 32.32},
    "Mons Mouton": {"lat": -84.6, "lon": 31.0},
}


def _bool(value) -> bool:
    return str(value).strip().lower() in {"yes", "true", "1", "y"}


def _data_signature() -> tuple[float, float]:
    return (FIVE_FILE.stat().st_mtime, MONS_FILE.stat().st_mtime)


@lru_cache(maxsize=2)
def _load_regions_cached(_signature: tuple[float, float]) -> dict:
    if not FIVE_FILE.exists():
        raise FileNotFoundError(f"Missing dataset file: {FIVE_FILE}")
    if not MONS_FILE.exists():
        raise FileNotFoundError(f"Missing dataset file: {MONS_FILE}")

    five = pd.read_csv(FIVE_FILE)
    mons = pd.read_csv(MONS_FILE)

    expected_five = {
        "data_type", "region", "patch", "slope_deg", "roughness",
        "boulder", "crater", "wide_upright_pct", "tall_upright_pct",
    }
    expected_mons = {
        "data_type", "patch", "row", "col", "relative_elevation_m",
        "slope_deg", "slope_uncertainty_deg", "boulder_height_m",
        "drift_m_s", "wide_upright_pct", "tall_upright_pct",
    }
    if not expected_five.issubset(five.columns):
        missing = sorted(expected_five - set(five.columns))
        raise ValueError(f"five_regions_SYNTHETIC.csv is missing columns: {missing}")
    if not expected_mons.issubset(mons.columns):
        missing = sorted(expected_mons - set(mons.columns))
        raise ValueError(f"mons_mouton_SYNTHETIC.csv is missing columns: {missing}")

    regions: dict = {}
    for name, group in five.groupby("region", sort=False):
        patches = []
        for _, r in group.sort_values("patch").iterrows():
            patches.append({
                "id": int(r["patch"]),
                "slope_deg": float(r["slope_deg"]),
                "roughness": float(r["roughness"]),
                "boulder": _bool(r["boulder"]),
                "crater": _bool(r["crater"]),
                "wide_upright_pct_synthetic": float(r["wide_upright_pct"]),
                "tall_upright_pct_synthetic": float(r["tall_upright_pct"]),
                "data_type": str(r["data_type"]),
                "hazard_data_available": True,
            })
        meta = REGION_META.get(name, {"lat": 0.0, "lon": 0.0})
        regions[name] = {
            "name": name,
            **meta,
            "patch_count": len(patches),
            "patches": patches,
            "data_type": "SYNTHETIC",
            "schema": "five_regions",
            "notes": "Synthetic demonstration dataset. Not measured lunar terrain.",
        }

    # Mons Mouton has a distinct schema. Preserve its original fields and do not
    # pretend that it contains crater labels or the same roughness measure.
    mons_patches = []
    for _, r in mons.sort_values("patch").iterrows():
        mons_patches.append({
            "id": int(r["patch"]),
            "row": int(r["row"]),
            "col": int(r["col"]),
            "slope_deg": float(r["slope_deg"]),
            "roughness": None,
            "relative_elevation_m": float(r["relative_elevation_m"]),
            "slope_uncertainty_deg": float(r["slope_uncertainty_deg"]),
            "boulder_height_m": float(r["boulder_height_m"]),
            "drift_m_s": float(r["drift_m_s"]),
            "boulder": float(r["boulder_height_m"]) > 0,
            "crater": None,
            "wide_upright_pct_synthetic": float(r["wide_upright_pct"]),
            "tall_upright_pct_synthetic": float(r["tall_upright_pct"]),
            "data_type": str(r["data_type"]),
            "hazard_data_available": False,
        })
    regions["Mons Mouton"] = {
        "name": "Mons Mouton",
        **REGION_META["Mons Mouton"],
        "patch_count": len(mons_patches),
        "patches": mons_patches,
        "data_type": "SYNTHETIC",
        "schema": "mons_mouton",
        "notes": (
            "Separate Mons Mouton synthetic dataset. Crater labels and the "
            "five-region roughness field are not supplied."
        ),
    }
    return regions


def load_regions() -> dict:
    return _load_regions_cached(_data_signature())


def get_region(region_name: str) -> dict:
    regions = load_regions()
    if region_name not in regions:
        raise KeyError(region_name)
    return regions[region_name]
