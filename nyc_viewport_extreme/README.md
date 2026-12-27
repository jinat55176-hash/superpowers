# NYC VIEWPORT EXTREME — RTX 6000-Class GPU Stress Test

A complete, executable **Blender 3.6 Python** generator that builds a massive,
Manhattan-inspired procedural city whose **primary target is 3D Viewport /
Material Preview performance** — not F12 rendering. Everything the script
creates is real, visible geometry: no hidden collections, no fake tricks.

---

## 1. What gets generated

| System | Details |
|---|---|
| **City grid** | Manhattan-proportioned avenues (26 m) + streets (17 m), sidewalks with curbs, lane markings, crosswalks — up to a ~3.2 km × 3.0 km island |
| **Districts** | Downtown (supertall cluster), Civic, Midtown, Central-Park-style green core, Parkside, Uptown brick row — each with its own massing/height rules |
| **Buildings** | Hundreds to ~1,500 unique buildings from 5 archetypes: glass curtain-wall towers (podium + setbacks + crown), Art-Deco setback towers, brick tenements, concrete mid-rises with balcony systems, warehouses |
| **Landmarks** | Empire-State-style stepped tower with spire, Chrysler-style radiant metal crown, modern supertall shard with antenna |
| **Windows** | A hybrid system: every window glass pane is **real per-building mesh geometry** (carrier quads with per-face glass variation), and the frame/mullion/sill assemblies are **face-instanced** onto those quads — up to **1,000,000+ genuine window instances** |
| **Architectural detail** | Spandrel bands, mullion fins, pilasters, cornices, parapets, fire escapes (platforms, diagonal stairs, ladders), balconies with glass rails, rooftop machinery, HVAC units with fans, wooden water tanks on legs, antennas with red beacons, satellite dishes, pipes, bulkheads, emissive billboards |
| **Street life** | Street lamps, traffic lights (emissive signals), hydrants, ~1,250 trees, parked and moving traffic (one-way streets), plazas, parking lots with stalls |
| **Infrastructure** | Suspension bridge (towers, catenary main cables, hangers, stiffening truss, ramps on columns), Warren-truss bridge with water piers, elevated rail viaduct with stations, tracks, ties |
| **Materials** | 49 Principled BSDF materials — 5 glass variants, metals, concrete, 4 bricks, asphalt, painted metals, water, copper patina, emissive signage — tuned for EEVEE Material Preview |
| **Benchmark UI** | A "NYC GPU Stress" sidebar panel: rebuild at any preset, instant complexity toggles, live statistics, and a 20 s auto-orbit viewport FPS measurement operator |

## 2. Requirements

- **Blender 3.6** (also runs on 3.3+ and 4.x — material/EEVEE settings use
  guarded version fallbacks).
- GPU: any modern GPU for LOW/MEDIUM; HIGH+ is meant for
  RTX 3080/4080/3090/4090-class; EXTREME/ULTRA target RTX 6000 Ada / A6000
  (48 GB) hardware.
- RAM: 8 GB (LOW) … 32 GB+ (ULTRA). Disk: 4–45 MB per saved .blend.

## 3. How to run

### Option A — GUI (recommended)

1. Open **Blender 3.6** → `Scripting` workspace.
2. `Text → Open` → select `nyc_viewport_extreme.py`.
3. Press **▶ Run Script** (or Alt+P).
4. Watch the console (`Window → Toggle System Console` on Windows) for the
   live build log and the final performance report.
5. The script saves `NYC_ViewportExtreme_<PRESET>.blend` (+ a `_report.txt`)
   into the script's folder (default `MEDIUM` preset) and configures the
   viewport for you.
6. Press `N` in the 3D View → **NYC GPU Stress** panel for benchmark tools.

### Option B — command line

```bash
# headless build, saves the .blend:
blender -b -P nyc_viewport_extreme.py -- --preset HIGH --out /path/to/dir

# build and open in the GUI for benchmarking:
blender nyc_viewport_extreme.py -- --preset ULTRA --out /path/to/dir
```

### CLI options

| Flag | Meaning |
|---|---|
| `--preset LOW\|MEDIUM\|HIGH\|EXTREME\|ULTRA` | complexity preset (default `MEDIUM`) |
| `--out DIR` | output directory for the .blend + report |
| `--scale 0.25…1.5` | fine-grained density multiplier on top of the preset |
| `--seed N` | deterministic seed (default 42 — same seed, same city) |
| `--no-save` | skip saving the .blend |
| `--no-bridges` / `--no-park` | disable bridges / the park |
| `--force` | regenerate even if the current file already contains a city |
| `--verify` | headless: verify evaluated dupli-instance count & transforms |

> Re-running the script inside a .blend that already contains the city does
> **not** regenerate — it only restores the benchmark panel. Use the panel's
> *Rebuild City* button or `--force` to regenerate.

## 4. Complexity presets (measured)

All numbers below are **measured output** (Blender 4.3 headless validation
run; generation is ~2× faster in a native 3.6 GUI on modern hardware).

| Preset | Blocks | Buildings | Window instances | Objects | Vertices | Source polys | Effective polys* | Gen time |
|---|---|---|---|---|---|---|---|---|
| LOW | 8×6 | 190 | 81,614 | 1,327 | 0.71 M | 0.37 M | ~2.5 M | ~1 s |
| MEDIUM | 12×8 | 415 | 183,240 | 2,705 | 1.80 M | 0.98 M | ~6.0 M | ~2 s |
| HIGH | 15×10 | 718 | 379,938 | 4,676 | 4.13 M | 2.33 M | ~12.4 M | ~5 s |
| EXTREME | 18×12 | 1,096 | 653,248 | 7,075 | 6.35 M | 3.44 M | ~20.9 M | ~9 s |
| ULTRA | 21×14 | 1,515 | 1,031,598 | 9,876 | 9.24 M | 4.85 M | ~32.6 M | ~14 s |

\* *Effective polys = source polygons + all instanced window frames drawn in
the viewport (≈ 2× as triangles). ULTRA draws ~65 M triangles plus ~1 M
object/instance draws — that is the workload.*

The workload grows gradually (~×1.6 per step). If performance becomes
unstable, **step down one preset** or toggle detail layers off (below).
The scene never runs infinite loops, memory bombs, or forced crashes.

## 5. Recommended viewport settings

The script applies these automatically; verify after generation:

- **Shading: Material Preview** (press `Z` → *Material Preview*). This is the
  benchmark's target mode — EEVEE + studio HDRI lighting.
- `Overlay ‣ Statistics` is enabled — watch live verts/objects in the corner.
- **Clip Start 1 m / Clip End 14000 m** (pre-set for the 3.2 km city).
- Lens 35 mm, perspective. A hero camera `CAM_NYC_Hero` is included
  (`Numpad 0`), plus a `SUN_NYC_Key` sun for Solid mode and final renders.
- Keep overlays lean while benchmarking: disable origins, wireframes,
  statistical heavy extras if you're chasing max FPS.
- EEVEE Legacy (3.6): screen-space reflections + refraction + GTAO are
  pre-enabled (`Render ‣ EEVEE`). SSR adds GPU load — turn it off for a
  "pure geometry" run, on for a "shading + geometry" run.
- Do **not** use Wireframe shading for benchmarking — it is CPU-bound and
  not representative.

## 6. Recommended benchmark procedure

1. **Warm up**: after generation, orbit the viewport for ~10 s (first frames
   build GPU buffers — ignore them).
2. **Baseline**: note FPS while orbiting smoothly (middle-mouse drag).
3. **Automated run**: `N` → *NYC GPU Stress* → **Run Viewport FPS Test (20 s)**.
   It auto-orbits and reports *avg / min / median / max FPS* from real draw
   callbacks to the console + a popup. Press `Esc` to abort.
4. **Record load**: run `nvidia-smi -l 1` in a terminal — note VRAM usage and
   GPU utilization during the orbit (ULTRA should push utilization to 95–100 %
   on most cards; VRAM use grows with evaluated geometry buffers).
5. **Ladder**: repeat at MEDIUM → HIGH → EXTREME → ULTRA (panel → *Rebuild
   City At Preset*, or rerun the script with `--preset X --force`).
   Record the FPS step-down — that is your stress curve.
6. **Zoom stress**: fly the camera to street level and orbit between towers —
   this maximizes overdraw + fill rate in addition to geometry load.
7. Optional: *Solid* mode vs *Material Preview* comparison isolates
   shading cost from geometry cost.

## 7. Reducing complexity instantly (LOD levers)

The sidebar panel exposes **instant** load reducers (no regeneration):

| Lever | Removes |
|---|---|
| Window instances | ~all window glass carriers + frame instances (biggest GPU lever) |
| Street props | lamps, traffic lights, hydrants |
| Trees | all vegetation |
| Cars | all vehicles |
| Bridges/viaduct | all bridges + elevated rail |
| Park terrain | park slabs/walls |

For a permanent reduction: rebuild at a lower preset, or
`--preset LOW --scale 0.6`. In the outliner you can also exclude any
`NYC_*` collection per view layer.

## 8. Scene organization

- Collections: `NYC_Ground`, `NYC_Streets`, `NYC_Downtown`, `NYC_Civic`,
  `NYC_Midtown`, `NYC_Parkside`, `NYC_Uptown`, `NYC_Landmarks`,
  `NYC_Facade_Instances` (window carriers + frame instances),
  `NYC_Park`, `NYC_Vegetation`, `NYC_StreetProps`, `NYC_Vehicles`,
  `NYC_Bridges`.
- Descriptive object names: `BLD_Downtown_glass_tower_0123`,
  `WI_Car_curtain_mid_BLD_…` (window glass carrier),
  `WI_Unit_…` (instanced frames), `SIDEWALK_R5C12`, `ROAD_AV_07`,
  `PROP_Lamp_…`, `VEG_Tree_…`, `VEH_Car_…`, `BRG_Suspension_Steel`,
  `LMK_Empire_Analog`, …
- The script embeds itself into the saved .blend as a Text datablock
  (`NYC_ViewPort_Extreme`) — open it in the Text Editor and press Run to
  restore the benchmark panel in a saved file.

## 9. Troubleshooting

| Symptom | Fix |
|---|---|
| Viewport slow / low FPS | Step down one preset; toggle *Window instances* off; hide `NYC_Facade_Instances`; reduce clip end; disable EEVEE SSR/GTAO |
| Stutter (not low FPS) | Dupli evaluation + draw submission is CPU/driver bound — close other apps, use EXTREME instead of ULTRA |
| Driver reset / TDR (Windows) | The presets are graduated — drop to the preset where it's stable, keep case airflow in check. This scene stresses the GPU by *workload*, never by memory bombs or loops |
| Out of memory / crash on ULTRA | Use EXTREME, or `--scale 0.8`; ensure ≥32 GB RAM; save before orbiting |
| Generation seems stuck | It isn't — large presets take ~10–15 s of geometry building (watch the console log) |
| Blender window blank after load of a saved .blend | Re-run the embedded `NYC_ViewPort_Extreme` text (restores panel + viewport config) |
| EEVEE looks flat | Material Preview uses the studio HDRI by default; enable *Scene Lights/World* in the shading popover for sun/world lighting |
| Panels/buttons missing | The UI classes are session-level, not saved in the .blend — re-run the script (see above) |
| Wrong Python/API errors on Blender 4.x | Script is 3.6-first with guarded fallbacks for 4.x input/property renames; regenerate on 3.6 for the canonical experience |

## 10. Technical notes (why this stresses a GPU honestly)

- **Real geometry**: building shells contain actual spandrels, fins,
  pilasters, balconies, fire-escape steel, roof machinery — merged per
  building (big GPU vertex buffers, real VRAM).
- **Efficient instancing**: each window's glass is a per-building carrier
  quad (with 6 % per-face dark-glass variation), and frame assemblies are
  *face-instanced* on those quads — orientation comes from the quad's
  winding, so one shared frame mesh draws hundreds of thousands of windows.
  Memory stays low while draw submission and geometry throughput go up —
  exactly what a viewport benchmark should measure.
- **No cheap tricks**: no subdivided blobs, no millions of meaningless
  cubes, no dependency on F12; everything is visible in the viewport by
  construction.
- **Determinism**: fixed seed → reproducible scenes for comparable runs.

## 11. Files

- `nyc_viewport_extreme.py` — the complete generator + benchmark UI
  (~2,800 lines, single file, no dependencies).
- `NYC_ViewportExtreme_<PRESET>.blend` — saved scene (output of a run).
- `NYC_ViewportExtreme_<PRESET>_report.txt` — the printed performance
  report, saved next to the .blend.
