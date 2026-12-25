# Antigravity Prompt — FIRMSITE add-on: Lunar Lander Bounce Landing

Act as a senior Three.js / full-stack engineer working inside my EXISTING FIRMSITE project. I have provided the project ZIP. Do not create a new project or redesign/rewrite the existing application.

## Non-negotiable preservation rules
1. Inspect the entire existing project before editing.
2. Preserve the existing folder structure, visual design, API, FastAPI backend, CSV datasets, region selector, patch selector, screening calculations, results panel, environment configuration, and deployment setup.
3. Do not delete, rename, replace, or regenerate existing working files unnecessarily.
4. Make only the minimum changes required to add the requested landing animation and its supporting UI.
5. Keep synthetic data labelled synthetic. Do not invent NASA data or claim flight-qualified validation.
6. If you need to change architecture, stop and explain why before doing so.

## Required feature: lander lands on the Moon and bounces
Add this feature inside the existing Three.js scene (`frontend/src/main.js`, currently using a procedural lander placeholder):
- Show a recognizable lunar lander with a central body, four landing legs and footpads.
- Show the existing stylized lunar terrain with craters/rocks.
- On clicking the existing **Simulate touchdown** button, animate the lander from above the surface down to the lunar ground.
- At first contact, show a clear `TOUCHDOWN` state.
- Show a visible but controlled small bounce/rebound: slight leg/body compression, upward rebound, and progressively smaller damped oscillations.
- Add a subtle, short-lived dust ring or contact effect at touchdown if it can be implemented cleanly.
- Finish with the lander resting on the surface and status `STABILIZED`.
- Status progression should be clear: `READY` → `DESCENDING` → `TOUCHDOWN` → `BOUNCING` (if you can expose it as a separate state) → `STABILIZED`.
- The animation must replay correctly every time the button is clicked, including while a previous animation is running.
- Keep drag-to-rotate and scroll-to-zoom working.
- Keep the existing Analyze Selected Patch workflow and all API behavior intact.
- Make it responsive and ensure it works on mobile/laptop browsers.

## Engineering requirements
- Use the existing Three.js dependency; do not add a framework or unnecessary dependencies.
- Use requestAnimationFrame and elapsed time-based animation (not frame-count-based movement).
- Use smooth easing for descent and damped oscillation for the rebound.
- Keep the animation code organized into small readable functions.
- Avoid memory leaks, duplicate canvas creation, duplicate event listeners, and multiple animation loops.
- Do not let the automatic analysis call interrupt or reset the final stabilized pose.
- Clearly label the animation as an illustrative scripted demonstration, not a validated physical simulation. Do not claim real lunar landing safety.
- If a Fusion 360 GLB model exists, inspect and integrate it with a procedural fallback. If it does not exist, preserve the current procedural lander and document the exact GLB path expected by the project.

## Test before completion
1. Run the backend and verify the existing health/bootstrap/patch/analyze endpoints still work.
2. Run `npm install` only if needed, then `npm run build` in `frontend`.
3. Open the frontend and verify the 3D scene loads.
4. Click Simulate touchdown and observe the full descent, contact, bounce and stabilization.
5. Click the button again during and after an animation to verify replay/restart behavior.
6. Verify analysis, region selection, patch selection, sliders, camera rotation and zoom still work.
7. Fix reproducible errors. Do not claim a test passed unless you actually ran it.
8. Report exactly which files changed, what was preserved, test results, and any remaining limitations.

## Deliverable
Modify the supplied project in place. Do not merely provide suggestions or isolated sample code. At the end, explain how I run it and what I should demonstrate to the AVISHKAAR judges. Keep the project professional and beginner-understandable.
