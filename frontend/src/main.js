import "./style.css";
import { LunarLandingScene, computeBounceProfile } from "./scene3d.js";

function resolveApiBase() {
  const configured = (import.meta.env.VITE_API_BASE || "").trim().replace(/\/$/, "");
  if (configured) return configured;
  const port = window.location.port;
  // When running Vite dev/preview servers separately, talk to local FastAPI on port 8000.
  if (port === "5173" || port === "4173") {
    return "http://127.0.0.1:8000";
  }
  // When served directly by FastAPI (any port) or same-origin proxy, use relative /api/... paths.
  return "";
}
const API = resolveApiBase();
const $ = (id) => document.getElementById(id);

let bootstrapData = null;
let currentRegion = null;
let currentPatch = null;
let lunarScene = null;
let lastSummary = null;
let lastAssessment = null;

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));
}

async function api(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({ detail: response.statusText }));
    throw new Error(detail.detail || `API error ${response.status}`);
  }
  return response.json();
}

function setApiStatus(text, cls = "") {
  $("apiStatus").textContent = text;
  $("apiStatus").className = `pill ${cls}`;
}

function showError(msg) {
  const el = $("errorBanner");
  if (!msg) {
    el.hidden = true;
    el.textContent = "";
    return;
  }
  el.hidden = false;
  el.textContent = msg;
}

function updateStageStrip(phase) {
  const order = ["READY", "DESCENDING", "TOUCHDOWN", "BOUNCING", "STABILIZED"];
  const idx = order.indexOf(phase);
  document.querySelectorAll(".stage-step").forEach((el) => {
    const step = el.dataset.stage;
    const sIdx = order.indexOf(step);
    el.className = "stage-step";
    if (phase === "STABILIZED" && sIdx <= idx) {
      el.classList.add("done");
    } else if (sIdx < idx) {
      el.classList.add("done");
    } else if (sIdx === idx) {
      el.classList.add(step === "TOUCHDOWN" || step === "BOUNCING" ? "warn" : "active");
    }
  });
}

function updateSimBadge(phase, paused = false) {
  const el = $("simState");
  if (paused) {
    el.textContent = `${phase} (PAUSED)`;
    el.className = "pill pending";
    return;
  }
  el.textContent = phase === "UNSAFE" ? "UNSAFE / TIPPED" : phase === "CAUTION" ? "CAUTION LANDING" : phase;
  if (phase === "STABILIZED") {
    el.className = "pill ok";
  } else if (phase === "UNSAFE") {
    el.className = "pill bad";
  } else if (phase === "CAUTION" || phase === "TOUCHDOWN" || phase === "BOUNCING" || phase === "DESCENDING") {
    el.className = "pill pending";
  } else {
    el.className = "pill";
  }
}

function drawAltitudeChart(history = []) {
  const canvas = $("altChart");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Grid lines
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  for (let i = 1; i <= 3; i++) {
    const y = (h / 4) * i;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Ground line label
  ctx.fillStyle = "#64748b";
  ctx.font = "10px ui-monospace, Consolas, monospace";
  ctx.fillText("5.5m", 6, 12);
  ctx.fillText("0m (Moon surface)", 6, h - 6);

  if (!history.length) return;
  const maxAlt = 5.9;
  const maxT = Math.max(4.5, history[history.length - 1].t || 1);

  ctx.strokeStyle = "#2563eb";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  history.forEach((pt, i) => {
    const x = 10 + (pt.t / maxT) * (w - 22);
    const y = h - 10 - (Math.min(maxAlt, pt.alt) / maxAlt) * (h - 20);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  const last = history[history.length - 1];
  const lx = 10 + (last.t / maxT) * (w - 22);
  const ly = h - 10 - (Math.min(maxAlt, last.alt) / maxAlt) * (h - 20);
  ctx.fillStyle = last.alt <= 0.02 ? "#16a34a" : "#d97706";
  ctx.beginPath();
  ctx.arc(lx, ly, 4, 0, Math.PI * 2);
  ctx.fill();
  $("sparkMeta").textContent = `${last.alt.toFixed(2)} m`;
}

function drawSlopeHistogram(bins = []) {
  const canvas = $("slopeHist");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  if (!bins.length) return;
  const maxCount = Math.max(1, ...bins.map((b) => b.count));
  const padL = 28;
  const padR = 14;
  const padT = 18;
  const padB = 34;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;
  const gap = 12;
  const barW = (innerW - gap * (bins.length - 1)) / bins.length;

  ctx.strokeStyle = "#cbd5e1";
  ctx.beginPath();
  ctx.moveTo(padL, padT + innerH);
  ctx.lineTo(w - padR, padT + innerH);
  ctx.stroke();

  const colors = ["#74c69d", "#95d5b2", "#f2cc73", "#e6a470", "#e07a7a"];
  bins.forEach((b, i) => {
    const bh = (b.count / maxCount) * innerH;
    const x = padL + i * (barW + gap);
    const y = padT + innerH - bh;
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(x, y, barW, bh);

    ctx.fillStyle = "#111827";
    ctx.font = "bold 11px Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(String(b.count), x + barW / 2, Math.max(12, y - 5));

    ctx.fillStyle = "#4b5563";
    ctx.font = "11px Inter, sans-serif";
    ctx.fillText(b.label, x + barW / 2, h - 12);
  });
  ctx.textAlign = "left";
}

function setOutcomeBanner(kind, title, detail) {
  const banner = $("outcomeBanner");
  if (!banner) return;
  banner.className = `outcome-banner ${kind}`;
  $("outcomeTitle").textContent = title;
  $("outcomeDetail").textContent = detail;
}

function handleTelemetry(tel) {
  $("telAlt").textContent = `${tel.altitude_m.toFixed(2)} m`;
  $("telVel").textContent = `${tel.velocity_m_s.toFixed(2)} m/s`;
  $("telMove").textContent = tel.movement;
  $("telPhase").textContent = tel.phase;
  $("telTouch").textContent = tel.touchdown;
  $("telBounce").textContent = String(tel.bounce_count);
  $("telStab").textContent = tel.stabilization;
  $("telStab").style.color =
    tel.phase === "UNSAFE"
      ? "#9b2c2c"
      : tel.phase === "CAUTION"
      ? "#92580c"
      : tel.stabilization === "STABILIZED"
      ? "#166534"
      : "#111827";
  updateSimBadge(tel.phase, tel.paused);
  updateStageStrip(tel.phase === "UNSAFE" || tel.phase === "CAUTION" ? "STABILIZED" : tel.phase);
  $("pauseBtn").textContent = tel.paused ? "▶ Resume" : "⏸ Pause";
  $("pauseBtn").disabled =
    tel.phase === "READY" || tel.phase === "STABILIZED" || tel.phase === "CAUTION" || tel.phase === "UNSAFE";
  drawAltitudeChart(tel.history);
}

function readLander() {
  return {
    mass_kg: Number($("mass").value),
    leg_spread_m: Number($("leg").value),
    cg_height_m: Number($("cg").value),
    vertical_speed_m_s: Number($("vertical").value),
    horizontal_drift_m_s: Number($("drift").value),
  };
}

function updateOutputs() {
  $("massOut").textContent = `${$("mass").value} kg`;
  $("legOut").textContent = `${Number($("leg").value).toFixed(1)} m`;
  $("cgOut").textContent = `${Number($("cg").value).toFixed(1)} m`;
  $("verticalOut").textContent = `${Number($("vertical").value).toFixed(1)} m/s`;
  $("driftOut").textContent = `${Number($("drift").value).toFixed(2)} m/s`;

  const lander = readLander();
  const profile = computeBounceProfile(lander);
  if ($("prevApex")) $("prevApex").textContent = `~${profile.firstBounceApex.toFixed(2)} m`;
  if ($("prevCount")) $("prevCount").textContent = String(profile.maxBounces);
  if ($("prevRest")) $("prevRest").textContent = profile.restitution.toFixed(2);

  // Immediately morph the 3D lander (leg spread, CoG height, mass bulk) live!
  lunarScene?.applyLanderConfig(lander);
}

function populateRegions() {
  const select = $("regionSelect");
  select.innerHTML = "";
  bootstrapData.regions.forEach((r) => {
    const opt = document.createElement("option");
    opt.value = r.name;
    opt.textContent = `${r.name} (${r.patch_count} patches · ${r.data_type})`;
    select.appendChild(opt);
  });
  select.value = bootstrapData.regions.some((r) => r.name === "Mons Mouton")
    ? "Mons Mouton"
    : bootstrapData.regions[0].name;
  loadSelectedRegion();
}

function loadSelectedRegion() {
  currentRegion = bootstrapData.regions.find((r) => r.name === $("regionSelect").value);
  if (!currentRegion) return;
  const patchSelect = $("patchSelect");
  patchSelect.innerHTML = "";
  currentRegion.patches.forEach((p) => {
    const opt = document.createElement("option");
    opt.value = String(p.id);
    opt.textContent = `Patch ${p.id} (slope ${p.slope_deg.toFixed(1)}°)`;
    patchSelect.appendChild(opt);
  });
  patchSelect.value = String(currentRegion.patches[0]?.id ?? 1);
  refreshPatch();
}

function refreshPatch() {
  if (!currentRegion) return;
  currentPatch = currentRegion.patches.find((p) => p.id === Number($("patchSelect").value));
  if (!currentPatch) return;
  lastAssessment = null;
  const facts = [
    `Dataset: ${currentPatch.data_type} (${currentRegion.name})`,
    `Slope: ${currentPatch.slope_deg.toFixed(2)}°`,
    currentPatch.roughness === null
      ? "Roughness: not supplied for this schema"
      : `Roughness: ${currentPatch.roughness.toFixed(3)}`,
    currentPatch.boulder_height_m !== undefined
      ? `Boulder height: ${currentPatch.boulder_height_m.toFixed(2)} m`
      : `Boulder flag: ${currentPatch.boulder ? "Yes" : "No"}`,
    currentPatch.crater === null
      ? "Crater labels: not supplied for Mons Mouton"
      : `Crater flag: ${currentPatch.crater ? "Yes" : "No"}`,
    currentPatch.slope_uncertainty_deg !== undefined
      ? `Slope uncertainty: ±${currentPatch.slope_uncertainty_deg.toFixed(2)}°`
      : "",
    currentPatch.relative_elevation_m !== undefined
      ? `Relative elevation: ${currentPatch.relative_elevation_m.toFixed(2)} m`
      : "",
  ].filter(Boolean);
  $("patchFacts").innerHTML = facts.map((x) => `<div>• ${escapeHtml(x)}</div>`).join("");
  $("sceneTitle").textContent = `${currentRegion.name} · Patch ${currentPatch.id}`;
  const badge = document.querySelector(".scene-overlay-badge");
  if (badge) {
    badge.textContent = `ILLUSTRATIVE SITE · ${currentRegion.name.toUpperCase()} · PATCH ${currentPatch.id} · ${currentPatch.slope_deg.toFixed(1)}° SLOPE (SYNTHETIC)`;
  }
  lunarScene?.applySiteContext(currentRegion.name, currentPatch);
  highlightSelectedHeatmapCell();
}

function highlightSelectedHeatmapCell() {
  if (!currentPatch) return;
  document.querySelectorAll(".hm-cell").forEach((el) => {
    el.classList.toggle("selected", Number(el.dataset.id) === currentPatch.id);
  });
}

function renderHazardChips(assessment, patch) {
  const chips = [];
  if (patch.boulder === true) chips.push({ text: "Boulder flagged", cls: "bad" });
  else chips.push({ text: "No boulder flagged", cls: "ok" });

  if (patch.crater === true) chips.push({ text: "Crater flagged", cls: "bad" });
  else if (patch.crater === null) chips.push({ text: "Crater labels N/A", cls: "warn" });
  else chips.push({ text: "No crater flagged", cls: "ok" });

  if (assessment.flags.includes("roughness_above_threshold")) {
    chips.push({ text: "High roughness", cls: "warn" });
  } else if (patch.roughness !== null) {
    chips.push({ text: `Roughness ${patch.roughness.toFixed(3)}`, cls: "ok" });
  }

  if (assessment.flags.includes("slope_exceeds_static_tip_limit")) {
    chips.push({ text: "Exceeds static tip limit", cls: "bad" });
  } else if (assessment.flags.includes("low_static_margin")) {
    chips.push({ text: "Low static margin (<3°)", cls: "warn" });
  } else {
    chips.push({ text: "Positive tip-over margin", cls: "ok" });
  }

  $("hazardChips").innerHTML = chips
    .map((c) => `<span class="chip ${c.cls}">${escapeHtml(c.text)}</span>`)
    .join("");
}

function renderRegionSummary(summary) {
  lastSummary = summary;
  $("regionalTitle").textContent = `${summary.region} — Patch Suitability Map (${summary.patch_count} Synthetic Patches)`;
  $("statPass").textContent = String(summary.counts["SCREENING-PASS"]);
  $("statPass").style.color = "#166534";
  $("statCaution").textContent = String(summary.counts.CAUTION);
  $("statCaution").style.color = "#92580c";
  $("statAvoid").textContent = String(summary.counts.AVOID);
  $("statAvoid").style.color = "#9b2c2c";
  $("statAvgSlope").textContent = `${summary.avg_slope_deg.toFixed(2)}°`;
  $("statAvgRough").textContent = summary.avg_roughness === null ? "N/A" : summary.avg_roughness.toFixed(3);

  const map = $("patchHeatmap");
  map.innerHTML = "";
  summary.patches.forEach((p) => {
    const btn = document.createElement("button");
    const cls = p.verdict === "SCREENING-PASS" ? "pass" : p.verdict === "CAUTION" ? "caution" : "avoid";
    btn.className = `hm-cell ${cls}`;
    btn.dataset.id = String(p.id);
    btn.textContent = String(p.id);
    btn.title = `Patch ${p.id}: ${p.verdict} | slope ${p.slope_deg.toFixed(1)}° | margin ${p.static_margin_deg.toFixed(1)}°`;
    btn.addEventListener("click", () => {
      $("patchSelect").value = String(p.id);
      refreshPatch();
      analyze();
    });
    map.appendChild(btn);
  });
  highlightSelectedHeatmapCell();
  drawSlopeHistogram(summary.slope_histogram);
}

async function analyze({ includeSummary = false } = {}) {
  if (!currentRegion || !currentPatch) return;
  const btn = $("analyzeBtn");
  const prevText = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Analyzing…";
  showError("");
  try {
    const lander = readLander();
    const result = await api("/api/analyze", {
      method: "POST",
      body: JSON.stringify({
        region: currentRegion.name,
        patch_id: currentPatch.id,
        lander,
      }),
    });
    const a = result.assessment;
    lastAssessment = a;
    $("verdict").textContent = a.verdict;
    $("verdict").style.color =
      a.verdict === "AVOID" ? "#9b2c2c" : a.verdict === "CAUTION" ? "#92580c" : "#166534";
    $("slope").textContent = `${a.slope_deg.toFixed(2)}°`;
    $("limit").textContent = `${a.tip_over_limit_deg.toFixed(2)}°`;
    $("margin").textContent = `${a.static_margin_deg.toFixed(2)}°`;
    renderHazardChips(a, result.patch);
    $("reasons").innerHTML = [...a.reasons, ...a.limitations]
      .map((x) => `<li>${escapeHtml(x)}</li>`)
      .join("");
    setApiStatus("API CONNECTED", "ok");

    if (includeSummary || !lastSummary || lastSummary.region !== currentRegion.name) {
      const summary = await api("/api/region-summary", {
        method: "POST",
        body: JSON.stringify({ region: currentRegion.name, lander }),
      });
      renderRegionSummary(summary);
    }
  } catch (err) {
    setApiStatus("API ERROR", "bad");
    showError(`Analysis failed: ${err.message}`);
  } finally {
    btn.disabled = false;
    btn.textContent = prevText;
  }
}

function wireControls() {
  $("regionSelect").addEventListener("change", () => {
    loadSelectedRegion();
    analyze({ includeSummary: true });
  });
  $("patchSelect").addEventListener("change", () => {
    refreshPatch();
    analyze();
  });
  ["mass", "leg", "cg", "vertical", "drift"].forEach((id) => {
    $(id).addEventListener("input", updateOutputs);
    // Keep tip-over limit, static margin, and 96-patch heatmap synced when geometry sliders settle.
    if (id === "leg" || id === "cg") {
      $(id).addEventListener("change", () => analyze({ includeSummary: true }));
    }
  });
  $("analyzeBtn").addEventListener("click", () => analyze({ includeSummary: true }));
  $("startLandingBtn").addEventListener("click", () => {
    setOutcomeBanner("idle", "Landing in progress (Moon gravity 1.62 m/s²)…", "Waiting for touchdown and final stabilization to report whether this region is safe or unsafe.");
    lunarScene?.startLanding(readLander(), lastAssessment);
  });
  $("replayBtn").addEventListener("click", () => {
    setOutcomeBanner("idle", "Replaying landing (Moon gravity 1.62 m/s²)…", "Waiting for touchdown and final stabilization to report whether this region is safe or unsafe.");
    lunarScene?.startLanding(readLander(), lastAssessment);
  });
  $("pauseBtn").addEventListener("click", () => {
    if (!lunarScene) return;
    const paused = lunarScene.togglePause();
    $("pauseBtn").textContent = paused ? "▶ Resume" : "⏸ Pause";
    updateSimBadge(lunarScene.phase, paused);
  });
  $("resetBtn").addEventListener("click", () => {
    setOutcomeBanner("idle", "Landing outcome will appear here after touchdown", "Select a region and patch, then click Start Landing to evaluate whether the region is safe or unsafe.");
    lunarScene?.reset();
  });
  $("zoomInBtn").addEventListener("click", () => lunarScene?.zoom(0.84));
  $("zoomOutBtn").addEventListener("click", () => lunarScene?.zoom(1.18));
  $("resetCamBtn").addEventListener("click", () => lunarScene?.resetCamera());

  const handleModelFile = async (file) => {
    if (!file || !lunarScene) return;
    const isStep = /\.(step|stp)$/i.test(file.name || "");
    $("glbStatus").textContent = isStep
      ? `Parsing STEP file ${file.name}… (first load may take a few seconds)`
      : `Loading ${file.name}…`;
    $("glbStatus").style.color = "#1d4ed8";
    try {
      const label = await lunarScene.loadModelFromFile(file);
      $("glbStatus").textContent = `Active: ${label}`;
      $("glbStatus").style.color = "#166534";
      $("scene")?.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (err) {
      console.error("CAD model upload failed:", err);
      lunarScene.useProceduralLander();
      // Set error text AFTER useProceduralLander() so onModelChange doesn't overwrite it!
      $("glbStatus").textContent = `Upload failed — using procedural lander (${err?.message || "invalid file"})`;
      $("glbStatus").style.color = "#9b2c2c";
    }
  };

  $("uploadModelBtn")?.addEventListener("click", () => $("glbInput")?.click());
  $("glbInput").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    await handleModelFile(file);
    e.target.value = "";
  });

  // Also support drag-and-drop directly onto the CAD panel!
  const dropZone = $("cadDropZone");
  if (dropZone) {
    ["dragenter", "dragover"].forEach((evt) => {
      dropZone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropZone.classList.add("drag-over");
      });
    });
    ["dragleave", "drop"].forEach((evt) => {
      dropZone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropZone.classList.remove("drag-over");
      });
    });
    dropZone.addEventListener("drop", async (e) => {
      const file = e.dataTransfer?.files?.[0];
      await handleModelFile(file);
    });
  }
  $("useProceduralBtn").addEventListener("click", () => {
    lunarScene?.useProceduralLander();
    $("glbStatus").style.color = "";
  });
}

async function start() {
  lunarScene = new LunarLandingScene($("scene"), {
    onTelemetry: handleTelemetry,
    onPhaseComplete: (finalPhase, info = {}) => {
      const regionName = currentRegion?.name || "Selected region";
      const patchLabel = currentPatch ? `Patch ${currentPatch.id} (${currentPatch.slope_deg.toFixed(1)}° slope)` : "selected patch";
      const bounces = info.bounceCount ?? 0;
      const bounceText = `${bounces} bounce${bounces === 1 ? "" : "s"}`;
      if (finalPhase === "UNSAFE" || info.outcomeMode === "avoid") {
        setOutcomeBanner(
          "unsafe",
          `UNSAFE REGION — ${regionName} · ${patchLabel}`,
          `${info.cause || "Hazard or excessive slope detected."} (${bounceText}, Moon gravity 1.62 m/s²). Screening result only on synthetic data.`
        );
      } else if (finalPhase === "CAUTION" || info.outcomeMode === "caution") {
        setOutcomeBanner(
          "caution",
          `CAUTION — BORDERLINE REGION: ${regionName} · ${patchLabel}`,
          `${info.cause || "Borderline slope or roughness."} Lander settled with a lean after ${bounceText}. Screening result only on synthetic data.`
        );
      } else {
        setOutcomeBanner(
          "safe",
          `SAFE REGION (SCREENING-PASS) — ${regionName} · ${patchLabel}`,
          `Clean landing settled upright after ${bounceText} under lunar gravity (1.62 m/s²). Screening result only on synthetic data — not flight-qualified.`
        );
      }
      // Refresh screening analysis without resetting the settled lander pose!
      analyze();
    },
    onModelChange: (kind, label) => {
      $("modelBadge").textContent = kind === "glb" ? "Fusion 360 GLB" : "Procedural Lander";
      $("modelBadge").className = kind === "glb" ? "pill ok" : "pill";
      $("glbStatus").textContent = `Active: ${label}`;
    },
  });

  updateOutputs();
  wireControls();

  try {
    bootstrapData = await api("/api/bootstrap");
    setApiStatus("API CONNECTED", "ok");
    $("dataNotice").textContent =
      bootstrapData.data_notice + " " + bootstrapData.ml_notice;
    $("mlNote").textContent = bootstrapData.ml_notice;
    // Use the patches already returned by /api/bootstrap (no redundant 6 extra requests!).
    populateRegions();
    await analyze({ includeSummary: true });
  } catch (err) {
    setApiStatus("API OFFLINE", "bad");
    $("dataNotice").textContent =
      `Cannot connect to backend at ${API}: ${err.message}. Start FastAPI using the instructions in README.md.`;
    showError("Backend API is currently unreachable. The 3D lunar landing & bounce animation still works locally!");
  }
}

start();
