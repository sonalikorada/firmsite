import math


DEFAULT_THRESHOLDS = {
    "max_slope_deg": 12.0,
    "max_roughness": 0.25,
    "min_margin_deg": 3.0,
}


def analyze_patch(patch: dict, lander: dict, thresholds: dict | None = None) -> dict:
    """Transparent geometric screening calculation; not a flight-qualified safety model."""
    cfg = {**DEFAULT_THRESHOLDS, **(thresholds or {})}
    leg_spread = float(lander["leg_spread_m"])
    cg_height = float(lander["cg_height_m"])
    mass = float(lander["mass_kg"])
    vertical_speed = float(lander["vertical_speed_m_s"])
    horizontal_drift = float(lander["horizontal_drift_m_s"])

    if min(leg_spread, cg_height, mass) <= 0:
        raise ValueError("Lander dimensions and mass must be positive.")
    if vertical_speed < 0 or horizontal_drift < 0:
        raise ValueError("Touchdown speeds cannot be negative.")
    if not (math.isfinite(leg_spread) and math.isfinite(cg_height) and math.isfinite(mass)):
        raise ValueError("Lander parameters must be finite numbers.")

    slope = float(patch["slope_deg"])
    tip_limit = math.degrees(math.atan((leg_spread / 2.0) / cg_height))
    margin = tip_limit - slope

    reasons: list[str] = []
    flags: list[str] = []

    if margin <= 0:
        flags.append("slope_exceeds_static_tip_limit")
        reasons.append(
            f"Terrain slope ({slope:.2f}°) exceeds the simplified geometric tip-over limit ({tip_limit:.2f}°)."
        )
    elif margin < cfg["min_margin_deg"]:
        flags.append("low_static_margin")
        reasons.append(
            f"Static tip-over margin ({margin:.2f}°) is below the {cfg['min_margin_deg']:.1f}° caution buffer."
        )
    else:
        reasons.append(
            f"Terrain slope ({slope:.2f}°) is below the simplified geometric tip-over limit ({tip_limit:.2f}°)."
        )

    if slope > cfg["max_slope_deg"]:
        flags.append("slope_above_threshold")
        reasons.append(
            f"Slope ({slope:.2f}°) exceeds the screening slope guideline ({cfg['max_slope_deg']:.1f}°)."
        )

    if patch.get("boulder") is True:
        flags.append("boulder_flagged")
        boulder_h = patch.get("boulder_height_m")
        if boulder_h is not None and float(boulder_h) > 0:
            reasons.append(
                f"A boulder ({float(boulder_h):.2f} m high) is flagged in the synthetic dataset."
            )
        else:
            reasons.append("A boulder is flagged in the supplied synthetic dataset.")

    if patch.get("crater") is True:
        flags.append("crater_flagged")
        reasons.append("A crater is flagged in the supplied synthetic dataset.")

    if patch.get("roughness") is not None:
        roughness = float(patch["roughness"])
        if roughness > cfg["max_roughness"]:
            flags.append("roughness_above_threshold")
            reasons.append(
                f"Dataset roughness ({roughness:.3f}) exceeds the screening threshold ({cfg['max_roughness']:.2f})."
            )
        else:
            reasons.append(
                f"Dataset roughness ({roughness:.3f}) is within the screening threshold ({cfg['max_roughness']:.2f})."
            )
    else:
        reasons.append("A comparable roughness value is not available in this dataset schema.")

    if patch.get("slope_uncertainty_deg") is not None:
        uncertainty = float(patch["slope_uncertainty_deg"])
        reasons.append(f"Slope uncertainty supplied by dataset: ±{uncertainty:.2f}°.")
    else:
        uncertainty = None

    if patch.get("hazard_data_available") is False:
        reasons.append("Complete crater labels are not supplied for the Mons Mouton dataset.")

    # Transparent rule-based screening category (NOT a mission-success probability).
    hard_hazard = any(x in flags for x in ("boulder_flagged", "crater_flagged"))
    if hard_hazard or margin <= 0:
        verdict = "AVOID"
    elif slope > cfg["max_slope_deg"] or margin < cfg["min_margin_deg"] or flags:
        verdict = "CAUTION"
    else:
        verdict = "SCREENING-PASS"

    # Illustrative static score ONLY for sorting/coloring visual charts (0-100).
    # It is strictly derived from the stated screening rules, never a flight probability.
    return {
        "verdict": verdict,
        "screening_only": True,
        "model_type": "transparent_rule_based_geometric_screening",
        "ml_model_used": False,
        "tip_over_limit_deg": round(tip_limit, 2),
        "slope_deg": round(slope, 2),
        "static_margin_deg": round(margin, 2),
        "roughness": round(float(patch["roughness"]), 3) if patch.get("roughness") is not None else None,
        "mass_kg": mass,
        "vertical_speed_m_s": vertical_speed,
        "horizontal_drift_m_s": horizontal_drift,
        "slope_uncertainty_deg": uncertainty,
        "thresholds_used": cfg,
        "flags": flags,
        "reasons": reasons,
        "limitations": [
            "Educational rule-based screening model only — not a validated NASA landing algorithm or ML predictor.",
            "Touchdown velocities and mass are echoed as configuration inputs; they are not fed into a validated contact-dynamics solver.",
            "All supplied CSV records are marked SYNTHETIC and must not be presented as measured lunar terrain.",
        ],
    }


def summarize_region(region: dict, lander: dict, thresholds: dict | None = None) -> dict:
    """Compute transparent screening verdict counts and patch-level map status for a region."""
    counts = {"SCREENING-PASS": 0, "CAUTION": 0, "AVOID": 0}
    slopes: list[float] = []
    roughness_vals: list[float] = []
    boulder_count = 0
    crater_count = 0
    patches_summary = []

    for patch in region["patches"]:
        result = analyze_patch(patch, lander, thresholds)
        verdict = result["verdict"]
        counts[verdict] += 1
        slopes.append(float(patch["slope_deg"]))
        if patch.get("roughness") is not None:
            roughness_vals.append(float(patch["roughness"]))
        if patch.get("boulder") is True:
            boulder_count += 1
        if patch.get("crater") is True:
            crater_count += 1
        patches_summary.append({
            "id": patch["id"],
            "slope_deg": result["slope_deg"],
            "roughness": result["roughness"],
            "static_margin_deg": result["static_margin_deg"],
            "verdict": verdict,
            "flags": result["flags"],
        })

    n = len(slopes) or 1
    avg_slope = round(sum(slopes) / n, 2)
    min_slope = round(min(slopes), 2) if slopes else 0.0
    max_slope = round(max(slopes), 2) if slopes else 0.0
    avg_roughness = (
        round(sum(roughness_vals) / len(roughness_vals), 3) if roughness_vals else None
    )

    # Slope histogram bins: [0-5), [5-10), [10-15), [15-20), [20+]
    bins = [
        {"label": "0–5°", "min": 0, "max": 5, "count": 0},
        {"label": "5–10°", "min": 5, "max": 10, "count": 0},
        {"label": "10–15°", "min": 10, "max": 15, "count": 0},
        {"label": "15–20°", "min": 15, "max": 20, "count": 0},
        {"label": "20°+", "min": 20, "max": float("inf"), "count": 0},
    ]
    for s in slopes:
        for b in bins:
            if b["min"] <= s < b["max"]:
                b["count"] += 1
                break

    return {
        "region": region["name"],
        "data_type": region["data_type"],
        "patch_count": len(region["patches"]),
        "counts": counts,
        "boulder_count": boulder_count,
        "crater_count": crater_count if region.get("schema") != "mons_mouton" else None,
        "avg_slope_deg": avg_slope,
        "min_slope_deg": min_slope,
        "max_slope_deg": max_slope,
        "avg_roughness": avg_roughness,
        "slope_histogram": [{"label": b["label"], "count": b["count"]} for b in bins],
        "patches": patches_summary,
        "screening_only": True,
    }
