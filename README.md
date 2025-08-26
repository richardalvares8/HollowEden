# Hollow Eden — Outpost Strategy (Browser MVP)

A lightweight browser prototype for your Hollow Eden design. Vanilla JS + Canvas, no build tools.

## Features
- 200×200 map with lazy-rendered camera
- Pre-placed HQ + 10 outpost markers
- Buildings with 10s construction and instant upgrades
- 4 abilities per building (pick any 2 to activate; simple enforcement in UI)
- Resources: Vials, Biomass, Power (cap vs usage)
- Processing converts biomass → vials
- Illegal sites gating HQ upgrades
- Solar flare zones (visualized) with timed global flare event
- Save/Load via LocalStorage

## Files
- `index.html` — UI + canvas
- `style.css` — minimal UI styling
- `main.js` — game logic
- `assets/` — placeholder

## Run Locally
Just open `index.html` in a modern browser.

## Deploy to GitHub Pages
1. Create a **public** GitHub repo, e.g., `hollow-eden`.
2. Upload these files to the repo root.
3. In GitHub, go to **Settings → Pages**.
4. Set **Source = Deploy from a branch**, select `main` and folder `/root`, then **Save**.
5. Wait for the green check. Your game will be live at:
   `https://<your-username>.github.io/<repo-name>/`

## Notes
- This is a scaffold MVP — systems, tuning, and art are minimal by design.
- Expand `Buildings` in `main.js` to add costs, power usage, and abilities.
- Integrate pathfinding and combat as next steps if desired.
