#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
================================================================================
 NYC VIEWPORT EXTREME  —  RTX 6000 CLASS GPU STRESS TEST
 Procedural Manhattan-style city generator for Blender 3.6
================================================================================

Generates a massive, dense, genuinely detailed New-York-City-inspired
metropolis whose primary target is **3D Viewport / Material Preview
performance** (not F12 rendering):

  * Hundreds of unique skyscrapers with per-building massing, setbacks,
    materials and window layouts (4 districts: Downtown, Civic, Midtown,
    Uptown + Central-Park-style green core).
  * Every major building gets REAL architectural geometry: window frames,
    glass panels, spandrel bands, mullion fins, pilasters, balconies,
    fire escapes, cornices, parapets, rooftop machinery, HVAC units,
    wooden water tanks, antennas, satellite dishes, pipes, bulkheads.
  * Windows use a hybrid system: the glass pane is real per-building
    mesh geometry (carrier quads with per-face glass variation) and the
    frame/mullion/sill assemblies are efficiently FACE-INSTANCED on those
    quads — hundreds of thousands of genuine window instances with a
    tiny memory footprint and a huge draw workload.
  * Full street grid: asphalt roads, lane markings, crosswalks, sidewalks
    with curbs, street lamps, traffic lights, hydrants, trees, parked and
    moving traffic (one-way streets, NYC style).
  * A suspension bridge, a Warren-truss bridge over the rivers and an
    elevated rail viaduct.
  * ~35 Principled-BSDF materials (glass variants, metals, concrete,
    brick, asphalt, painted metal, emissive billboards/lamps/signals)
    tuned for EEVEE Material Preview.

 COMPLEXITY PRESETS (graduated GPU workload):
     LOW  <  MEDIUM  <  HIGH  <  EXTREME  <  ULTRA
 The workload grows gradually; if the viewport becomes unstable, rebuild
 at a lower preset or toggle detail collections off in the "NYC GPU
 Stress" sidebar panel. The scene NEVER runs infinite loops, allocates
 memory bombs, or forces crashes.

 HOW TO RUN
 ----------
   GUI:      open Blender 3.6 -> Scripting tab -> Open this file -> Run Script
   CLI:      blender -b -P nyc_viewport_extreme.py -- --preset HIGH
             blender nyc_viewport_extreme.py -- --preset ULTRA --out /path
   Options:  --preset LOW|MEDIUM|HIGH|EXTREME|ULTRA   (default MEDIUM)
             --out   /output/dir       (default: dir of this script / cwd)
             --scale 0.25..1.5         (fine-grained density multiplier)
             --seed N                  (default 42, deterministic)
             --no-save                 (skip .blend saving)
             --no-bridges / --no-park  (disable those systems)
             --force                   (regenerate even if the file already
                                       contains a city)
             --verify                  (headless: verify dupli instances)

 Re-running the script inside a .blend that already contains the city only
 restores the 'NYC GPU Stress' sidebar panel — nothing is regenerated.

 After generation the script saves  <out>/NYC_ViewportExtreme_<PRESET>.blend
 plus a matching report .txt and prints a full performance report.

 Requires Blender 3.6 (runs on 3.3+ and 4.x with guarded fallbacks).
 Author: generated for the Arena.ai Agent Mode benchmark suite.
================================================================================
"""

import bpy
import sys
import os
import time
import math
import random
import traceback
from math import radians, sin, cos, ceil, floor, sqrt
from mathutils import Matrix, Vector, Euler, Quaternion

# ==============================================================================
#  1. GLOBAL CONFIGURATION — complexity presets
# ==============================================================================

DEFAULT_PRESET = "MEDIUM"

# --- city grid constants (metres, Manhattan-proportioned) --------------------
AV_W = 26.0     # avenue width  (N-S roads, wide)
ST_W = 17.0     # street width  (E-W roads, narrow)
SW_W = 6.5      # sidewalk width
BLOCK_X = 112.0 # block interior (X)
BLOCK_Y = 186.0 # block interior (Y)
MARGIN = 90.0   # island margin around the grid

PITCH_X = AV_W + BLOCK_X + 2.0 * SW_W
PITCH_Y = ST_W + BLOCK_Y + 2.0 * SW_W

Z_ROAD = 0.06      # asphalt top
Z_SWALK = 0.19     # sidewalk top (curb)
Z_LOT = 0.13       # interior lot slab top
WATER_Z = -5.0     # river surface

PRESETS = {
    #              grid      lot  window  detail  lamps tlites hyds trees cars  xwalk
    "LOW":     dict(blocks=(8, 6),   fill=0.78, cap=260,  detail=0.55,
                    lamps=130,  tl=28,  hyd=24,  trees=150,  cars=55,  xwalk=4),
    "MEDIUM":  dict(blocks=(12, 8),  fill=0.84, cap=400,  detail=0.70,
                    lamps=250,  tl=55,  hyd=42,  trees=320,  cars=125, xwalk=3),
    "HIGH":    dict(blocks=(15, 10), fill=0.88, cap=520,  detail=0.85,
                    lamps=400,  tl=95,  hyd=75,  trees=560,  cars=240, xwalk=2),
    "EXTREME": dict(blocks=(18, 12), fill=0.92, cap=640,  detail=1.00,
                    lamps=580,  tl=150, hyd=110, trees=850,  cars=420, xwalk=1),
    "ULTRA":   dict(blocks=(21, 14), fill=0.93, cap=740,  detail=1.15,
                    lamps=800,  tl=220, hyd=160, trees=1250, cars=700, xwalk=1),
}
PRESET_ORDER = ["LOW", "MEDIUM", "HIGH", "EXTREME", "ULTRA"]

# CLI overrides (filled by parse_args)
ARGS = dict(preset=DEFAULT_PRESET, out=None, scale=1.0, seed=42,
            save=True, bridges=True, park=True, verify=False, force=False)

BL_VERSION = bpy.app.version

# ==============================================================================
#  2. RUNTIME STATE
# ==============================================================================

RNG = random.Random(ARGS["seed"])
CITY = {}                    # layout info filled by compute_layout()
MATLIB = {}                  # name -> bpy material
FRAME_MESHES = {}            # (bucket, style) -> bpy mesh (window frames)
PROP_MESHES = {}             # name -> bpy mesh (lamps, trees, cars, ...)
COLL = {}                    # name -> bpy collection
STATS = dict(buildings=0, windows=0, window_polys=0, landmark=0,
             lots=0, plazas=0, parking=0, carriers=0,
             archetypes={}, districts={})

_T0 = time.perf_counter()


def log(msg):
    print("[NYC] %s" % msg)


# ==============================================================================
#  3. MATERIAL LIBRARY  (Principled BSDF, tuned for EEVEE Material Preview)
# ==============================================================================

def _set_input(node, names, value):
    """Set a Principled input trying several Blender-version aliases."""
    for n in names:
        s = node.inputs.get(n)
        if s is not None:
            try:
                s.default_value = value
                return True
            except Exception:
                pass
    return False


def _new_mat(name, color, rough=0.8, metal=0.0, spec=0.5,
             emission=None, emit_strength=0.0):
    if name in MATLIB:
        return MATLIB[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = None
    for n in m.node_tree.nodes:
        if n.type == 'BSDF_PRINCIPLED':
            bsdf = n
            break
    if bsdf is not None:
        _set_input(bsdf, ["Base Color"], (*color, 1.0))
        _set_input(bsdf, ["Metallic"], metal)
        _set_input(bsdf, ["Roughness"], rough)
        # 3.6: "Specular"; 4.x: "Specular IOR Level"
        _set_input(bsdf, ["Specular", "Specular IOR Level"], spec)
        if emission is not None:
            # 3.6: "Emission"; 4.x: "Emission Color"
            _set_input(bsdf, ["Emission", "Emission Color"], (*emission, 1.0))
            _set_input(bsdf, ["Emission Strength"], emit_strength)
    MATLIB[name] = m
    return m


def build_materials():
    """~35 materials with genuinely varied color/roughness/metallic."""
    # architectural glass (reflective, EEVEE-friendly metallic model)
    _new_mat("Facade_Glass_Teal",  (0.05, 0.10, 0.12), 0.05, 0.92, 0.5)
    _new_mat("Facade_Glass_Blue",  (0.06, 0.10, 0.17), 0.08, 0.85, 0.5)
    _new_mat("Facade_Glass_Green", (0.07, 0.13, 0.11), 0.10, 0.80, 0.5)
    _new_mat("Facade_Glass_Smoke", (0.10, 0.09, 0.09), 0.12, 0.75, 0.5)
    _new_mat("Facade_Glass_Dark",  (0.02, 0.03, 0.05), 0.16, 0.55, 0.7)
    # metals / painted metal
    _new_mat("Metal_DarkPaint",  (0.09, 0.10, 0.11), 0.45, 0.85, 0.4)
    _new_mat("Metal_White",      (0.75, 0.75, 0.72), 0.50, 0.05, 0.4)
    _new_mat("Metal_Bronze",     (0.17, 0.11, 0.06), 0.35, 0.95, 0.5)
    _new_mat("Metal_Galvanized", (0.50, 0.52, 0.55), 0.55, 0.90, 0.4)
    _new_mat("Metal_SteelTruss", (0.33, 0.38, 0.35), 0.60, 0.80, 0.4)
    _new_mat("Metal_Antenna",    (0.80, 0.80, 0.78), 0.40, 0.10, 0.4)
    _new_mat("Rail_Steel",       (0.30, 0.28, 0.26), 0.35, 0.90, 0.5)
    # concrete / masonry
    _new_mat("Concrete_Light",   (0.55, 0.55, 0.53), 0.90, 0.00, 0.35)
    _new_mat("Concrete_Tower",   (0.72, 0.69, 0.62), 0.75, 0.00, 0.35)
    _new_mat("Concrete_Dark",    (0.28, 0.28, 0.28), 0.95, 0.00, 0.3)
    _new_mat("Brick_Red",        (0.42, 0.16, 0.12), 0.85, 0.00, 0.3)
    _new_mat("Brick_Brown",      (0.30, 0.19, 0.14), 0.85, 0.00, 0.3)
    _new_mat("Brick_Tan",        (0.55, 0.40, 0.30), 0.85, 0.00, 0.3)
    _new_mat("Brick_Gray",       (0.40, 0.40, 0.41), 0.85, 0.00, 0.3)
    _new_mat("Stone_Limestone",  (0.78, 0.75, 0.68), 0.70, 0.00, 0.35)
    # ground / streets
    _new_mat("Asphalt_Road",     (0.055, 0.055, 0.06), 0.95, 0.00, 0.3)
    _new_mat("Mark_White",       (0.80, 0.80, 0.78), 0.60, 0.00, 0.3)
    _new_mat("Mark_Yellow",      (0.85, 0.70, 0.05), 0.60, 0.00, 0.3)
    _new_mat("Concrete_Lot",     (0.40, 0.40, 0.39), 0.92, 0.00, 0.3)
    # roofs / rooftop machinery
    _new_mat("Roof_Bitumen",     (0.13, 0.13, 0.13), 0.95, 0.00, 0.3)
    _new_mat("Roof_Gravel",      (0.35, 0.34, 0.32), 0.90, 0.00, 0.3)
    _new_mat("Wood_Tank",        (0.35, 0.24, 0.15), 0.80, 0.00, 0.3)
    _new_mat("Copper_Patina",    (0.28, 0.55, 0.44), 0.40, 0.70, 0.5)
    # vehicles
    _new_mat("Car_Red",    (0.55, 0.06, 0.05), 0.25, 0.15, 0.5)
    _new_mat("Car_Blue",   (0.06, 0.15, 0.45), 0.25, 0.15, 0.5)
    _new_mat("Car_White",  (0.85, 0.85, 0.83), 0.30, 0.05, 0.5)
    _new_mat("Car_Black",  (0.05, 0.05, 0.06), 0.20, 0.20, 0.5)
    _new_mat("Car_Silver", (0.55, 0.57, 0.60), 0.20, 0.90, 0.5)
    _new_mat("Glass_Car",  (0.02, 0.02, 0.03), 0.10, 0.60, 0.7)
    _new_mat("Tire_Rubber", (0.02, 0.02, 0.02), 0.95, 0.00, 0.3)
    # vegetation / terrain / water
    _new_mat("Tree_Bark",   (0.20, 0.14, 0.10), 0.90, 0.00, 0.3)
    _new_mat("Tree_Foliage",(0.10, 0.30, 0.10), 0.85, 0.00, 0.3)
    _new_mat("Grass_Park",  (0.09, 0.27, 0.08), 0.90, 0.00, 0.3)
    _new_mat("Water_River", (0.04, 0.09, 0.14), 0.06, 0.30, 0.8)
    _new_mat("Dirt_Earth",  (0.24, 0.18, 0.12), 0.95, 0.00, 0.3)
    # emissives (signage, lamps, aircraft beacons)
    _new_mat("Beacon_Red",  (1.0, 0.05, 0.03), 0.4, 0.0, 0.5,
             emission=(1.0, 0.05, 0.03), emit_strength=6.0)
    _new_mat("Lamp_Warm",   (1.0, 0.85, 0.60), 0.4, 0.0, 0.5,
             emission=(1.0, 0.85, 0.60), emit_strength=4.0)
    _new_mat("Signal_Red",  (1.0, 0.10, 0.05), 0.3, 0.0, 0.5,
             emission=(1.0, 0.10, 0.05), emit_strength=3.0)
    _new_mat("Signal_Amber",(1.0, 0.60, 0.05), 0.3, 0.0, 0.5,
             emission=(1.0, 0.60, 0.05), emit_strength=3.0)
    _new_mat("Signal_Green",(0.1, 1.0, 0.15), 0.3, 0.0, 0.5,
             emission=(0.1, 1.0, 0.15), emit_strength=3.0)
    _new_mat("Billboard_Red",   (0.9, 0.1, 0.08), 0.4, 0.0, 0.5,
             emission=(0.95, 0.08, 0.05), emit_strength=3.5)
    _new_mat("Billboard_Cyan",  (0.05, 0.7, 0.85), 0.4, 0.0, 0.5,
             emission=(0.05, 0.75, 0.9), emit_strength=3.5)
    _new_mat("Billboard_White", (0.9, 0.9, 0.88), 0.4, 0.0, 0.5,
             emission=(0.95, 0.95, 0.92), emit_strength=3.0)
    _new_mat("Billboard_Gold",  (0.95, 0.75, 0.2), 0.4, 0.0, 0.5,
             emission=(1.0, 0.78, 0.22), emit_strength=3.5)
    log("materials ready: %d" % len(MATLIB))


# ==============================================================================
#  4. MESH BUILDER  —  fast pure-python geometry accumulator
# ==============================================================================

class MB(object):
    """Accumulates verts/faces in python lists, material + smooth flags per
    face, then bakes one mesh datablock.  All helpers take WORLD coordinates;
    call build_* with a pivot to get local coords."""

    __slots__ = ("v", "f", "mi", "sm", "mats", "_mat_idx")

    def __init__(self):
        self.v = []
        self.f = []
        self.mi = []
        self.sm = []
        self.mats = []
        self._mat_idx = {}

    # ---- internals -----------------------------------------------------------
    def mati(self, mat_name):
        i = self._mat_idx.get(mat_name)
        if i is None:
            self.mats.append(mat_name)
            i = len(self.mats) - 1
            self._mat_idx[mat_name] = i
        return i

    def _vert(self, p):
        self.v.append((p[0], p[1], p[2]))
        return len(self.v) - 1

    def face(self, ids, mat, smooth=False):
        if len(ids) < 3:
            return
        self.f.append(ids)
        self.mi.append(self.mati(mat))
        self.sm.append(1 if smooth else 0)

    def quad(self, p0, p1, p2, p3, mat, smooth=False):
        self.face((self._vert(p0), self._vert(p1),
                   self._vert(p2), self._vert(p3)), mat, smooth)

    # ---- primitives ----------------------------------------------------------
    def box(self, x0, y0, z0, x1, y1, z1, mat, matrix=None, smooth=False):
        """Axis-aligned (or matrix-transformed) box. Minimum sizes clamped."""
        sx, sy, sz = x1 - x0, y1 - y0, z1 - z0
        if sx < 0.02: x1 = x0 + 0.02
        if sy < 0.02: y1 = y0 + 0.02
        if sz < 0.02: z1 = z0 + 0.02
        cs = ((x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
              (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1))
        if matrix is not None:
            cs = [matrix @ Vector(c) for c in cs]
        b = len(self.v)
        for c in cs:
            self.v.append((c[0], c[1], c[2]))
        F = self.f
        F.append((b + 4, b + 5, b + 6, b + 7))            # +Z
        F.append((b + 0, b + 3, b + 2, b + 1))            # -Z
        F.append((b + 0, b + 1, b + 5, b + 4))            # -Y
        F.append((b + 3, b + 2, b + 6, b + 7))            # +Y
        F.append((b + 0, b + 4, b + 7, b + 3))            # -X
        F.append((b + 1, b + 2, b + 6, b + 5))            # +X
        mi, sm = self.mati(mat), (1 if smooth else 0)
        self.mi.extend([mi] * 6)
        self.sm.extend([sm] * 6)

    def ring_box(self, x0, y0, x1, y1, z0, z1, t, mat):
        """Rectangular ring (parapet/wall): 4 boxes of thickness t."""
        self.box(x0 - t, y0 - t, z0, x1 + t, y0, z1, mat)
        self.box(x0 - t, y1, z0, x1 + t, y1 + t, z1, mat)
        self.box(x0 - t, y0, z0, x0, y1, z1, mat)
        self.box(x1, y0, z0, x1 + t, y1, z1, mat)

    def cyl(self, cx, cy, z0, z1, r0, r1, seg, mat,
            caps=True, smooth=True, axis='Z'):
        """Tapered cylinder (r0 bottom -> r1 top). Vertical Z or horizontal."""
        if r1 is None:
            r1 = r0
        if axis == 'Z':
            ring0, ring1 = [], []
            for i in range(seg):
                a = 2.0 * math.pi * i / seg
                ca, sa = cos(a), sin(a)
                ring0.append((cx + r0 * ca, cy + r0 * sa, z0))
                ring1.append((cx + r1 * ca, cy + r1 * sa, z1))
            self._stitch(ring0, ring1, mat, smooth, caps)
        else:
            # horizontal cylinder along given axis ('X' or 'Y')
            ring0, ring1 = [], []
            for i in range(seg):
                a = 2.0 * math.pi * i / seg
                ca, sa = cos(a), sin(a)
                if axis == 'X':
                    ring0.append((cx, cy + r0 * sa, z0 + r0 * ca))
                    ring1.append((cx, cy + r1 * sa, z1 + r1 * ca))
                else:
                    ring0.append((cx + r0 * sa, cy, z0 + r0 * ca))
                    ring1.append((cx + r1 * sa, cy, z1 + r1 * ca))
            self._stitch(ring0, ring1, mat, smooth, caps)

    def _stitch(self, ring0, ring1, mat, smooth, caps):
        n = len(ring0)
        b = len(self.v)
        for p in ring0:
            self.v.append(p)
        for p in ring1:
            self.v.append(p)
        F, mi, sm = self.f, self.mati(mat), (1 if smooth else 0)
        for i in range(n):
            j = (i + 1) % n
            F.append((b + i, b + j, b + n + j, b + n + i))
            self.mi.append(mi)
            self.sm.append(sm)
        if caps:
            F.append(tuple(range(b + n - 1, b - 1, -1)))     # bottom (reversed)
            self.mi.append(mi); self.sm.append(0)
            F.append(tuple(range(b + n, b + 2 * n)))         # top
            self.mi.append(mi); self.sm.append(0)

    def cone(self, cx, cy, z0, z1, r, seg, mat, smooth=True):
        """Cone pointing +Z (water tank caps, spires)."""
        ring = []
        for i in range(seg):
            a = 2.0 * math.pi * i / seg
            ring.append((cx + r * cos(a), cy + r * sin(a), z0))
        b = len(self.v)
        for p in ring:
            self.v.append(p)
        apex = self._vert((cx, cy, z1))
        F, mi, sm = self.f, self.mati(mat), (1 if smooth else 0)
        for i in range(seg):
            j = (i + 1) % seg
            F.append((b + i, b + j, apex))
            self.mi.append(mi); self.sm.append(sm)
        F.append(tuple(range(b + seg - 1, b - 1, -1)))       # base
        self.mi.append(mi); self.sm.append(0)

    def sphere(self, cx, cy, cz, rx, ry, rz, su, sv, mat, smooth=True):
        """UV ellipsoid (tree canopies, domes, beacons)."""
        grid = []
        for j in range(sv + 1):
            phi = math.pi * j / sv
            row = []
            for i in range(su):
                th = 2.0 * math.pi * i / su
                row.append((cx + rx * sin(phi) * cos(th),
                            cy + ry * sin(phi) * sin(th),
                            cz + rz * cos(phi)))
            grid.append(row)
        b = len(self.v)
        for row in grid:
            for p in row:
                self.v.append(p)
        F, mi, sm = self.f, self.mati(mat), (1 if smooth else 0)
        for j in range(sv):
            for i in range(su):
                k = (i + 1) % su
                a = b + j * su + i
                a2 = b + j * su + k
                a3 = b + (j + 1) * su + k
                a4 = b + (j + 1) * su + i
                if j == 0:
                    F.append((a, a4, a3))          # top fan (outward)
                    self.mi.append(mi); self.sm.append(sm)
                elif j == sv - 1:
                    F.append((a, a2, a4))          # bottom fan (outward)
                    self.mi.append(mi); self.sm.append(sm)
                else:
                    F.append((a, a4, a3, a2))      # reversed -> outward
                    self.mi.append(mi); self.sm.append(sm)

    def tube(self, points, r, seg, mat, smooth=True):
        """Tube along a polyline (cables, pipes). Parallel-transport frames."""
        if len(points) < 2:
            return
        pts = [Vector(p) for p in points]
        rings = []
        for idx, p in enumerate(pts):
            if idx == 0:
                t = (pts[1] - pts[0]).normalized()
            elif idx == len(pts) - 1:
                t = (pts[-1] - pts[-2]).normalized()
            else:
                t = (pts[idx + 1] - pts[idx - 1]).normalized()
            up = Vector((0.0, 0.0, 1.0))
            if abs(t.dot(up)) > 0.9:
                up = Vector((1.0, 0.0, 0.0))
            side = t.cross(up).normalized()
            u = side.cross(t).normalized()
            ring = []
            for i in range(seg):
                a = 2.0 * math.pi * i / seg
                ring.append(p + r * (u * cos(a) + side * sin(a)))
            rings.append(ring)
        b = len(self.v)
        for ring in rings:
            for p in ring:
                self.v.append((p.x, p.y, p.z))
        n = len(pts)
        F, mi, sm = self.f, self.mati(mat), (1 if smooth else 0)
        for k in range(n - 1):
            for i in range(seg):
                j = (i + 1) % seg
                a = b + k * seg + i
                a2 = b + k * seg + j
                a3 = b + (k + 1) * seg + j
                a4 = b + (k + 1) * seg + i
                F.append((a, a2, a3, a4))
                self.mi.append(mi); self.sm.append(sm)

    # ---- baking --------------------------------------------------------------
    def empty(self):
        return len(self.f) == 0

    def counts(self):
        return len(self.v), len(self.f)

    def build_mesh(self, name, pivot=(0.0, 0.0, 0.0)):
        me = bpy.data.meshes.new(name)
        px, py, pz = pivot
        if px or py or pz:
            verts = [(x - px, y - py, z - pz) for (x, y, z) in self.v]
        else:
            verts = self.v
        me.from_pydata(verts, [], self.f)
        try:
            me.update(calc_edges=True)
        except Exception:
            me.update()
        for mn in self.mats:
            m = MATLIB.get(mn)
            if m is not None:
                me.materials.append(m)
        if self.mi:
            try:
                me.polygons.foreach_set("material_index", self.mi)
                me.polygons.foreach_set("use_smooth", self.sm)
                me.update()
            except Exception:
                for p, k in zip(me.polygons, self.mi):
                    p.material_index = k
        return me

    def build_object(self, name, collection, pivot=(0.0, 0.0, 0.0)):
        if self.empty():
            return None
        me = self.build_mesh(name, pivot)
        ob = bpy.data.objects.new(name, me)
        ob.location = pivot
        if collection is not None:
            collection.objects.link(ob)
        return ob


# ==============================================================================
#  5. WINDOW SYSTEM  —  face-instanced frames on real glass carrier quads
# ==============================================================================

# bucket: (width, height, horizontal spacing, frame style)
WINDOW_BUCKETS = {
    "punch_small": dict(w=1.15, h=1.45, spacing=1.95, fh=3.2),
    "punch_mid":   dict(w=1.30, h=1.65, spacing=2.15, fh=3.5),
    "curtain_mid": dict(w=2.25, h=2.75, spacing=2.42, fh=3.5),
    "curtain_tall":dict(w=2.25, h=3.10, spacing=2.42, fh=3.9),
    "shop_large":  dict(w=3.90, h=3.50, spacing=4.60, fh=4.2),
}

GLASS_VARIANTS = ["Facade_Glass_Teal", "Facade_Glass_Blue",
                  "Facade_Glass_Green", "Facade_Glass_Smoke"]


def patches_total(patches):
    return sum(len(v) for v in patches.groups.values())


def _frame_geometry(mb, bucket, style):
    """Frame-only window assembly in the XY plane (X=width, Y=height,
    Z=outward depth). The glass itself is the carrier quad at Z=0."""
    w, h = bucket["w"], bucket["h"]
    if style == "curtain":
        # top/bottom caps + centre mullion (thin, dark)
        mb.box(-w / 2, 0.0, -0.01, w / 2, 0.14, 0.10, "Metal_DarkPaint")
        mb.box(-w / 2, h - 0.14, -0.01, w / 2, h, 0.10, "Metal_DarkPaint")
        mb.box(-0.04, 0.0, 0.0, 0.04, h, 0.09, "Metal_DarkPaint")
    elif style == "punch_dark" or style == "punch_white":
        fm = "Metal_White" if style == "punch_white" else "Metal_DarkPaint"
        bd = 0.09
        mb.box(-w / 2, 0.0, -0.01, -w / 2 + bd, h, 0.13, fm)          # left
        mb.box(w / 2 - bd, 0.0, -0.01, w / 2, h, 0.13, fm)            # right
        mb.box(-w / 2, h - bd, -0.01, w / 2, h, 0.13, fm)             # top
        mb.box(-w / 2, 0.0, -0.01, w / 2, 0.12, 0.13, fm)             # bottom
        mb.box(-w / 2 - 0.08, -0.06, 0.0, w / 2 + 0.08, 0.02, 0.16, fm)  # sill
    elif style == "shop":
        mb.box(-w / 2, 0.16, -0.01, -w / 2 + 0.10, h - 0.45, 0.12, "Metal_DarkPaint")
        mb.box(w / 2 - 0.10, 0.16, -0.01, w / 2, h - 0.45, 0.12, "Metal_DarkPaint")
        mb.box(-w / 2, h - 0.45, -0.01, w / 2, h - 0.32, 0.11, "Metal_DarkPaint")
        mb.box(-w / 2, 0.0, -0.01, w / 2, 0.16, 0.13, "Metal_Bronze")   # kickplate
        mb.box(-w / 2, h - 0.30, 0.0, w / 2, h, 0.16, "Metal_DarkPaint")# fascia
    else:  # "landmark" stone frame
        bd = 0.12
        mb.box(-w / 2, 0.0, -0.01, -w / 2 + bd, h, 0.14, "Stone_Limestone")
        mb.box(w / 2 - bd, 0.0, -0.01, w / 2, h, 0.14, "Stone_Limestone")
        mb.box(-w / 2, h - bd, -0.01, w / 2, h, 0.14, "Stone_Limestone")
        mb.box(-w / 2, 0.0, -0.01, w / 2, 0.13, 0.14, "Stone_Limestone")
        mb.box(-w / 2 - 0.10, -0.07, 0.0, w / 2 + 0.10, 0.02, 0.18, "Stone_Limestone")


FRAME_STYLES = {}  # style key -> mesh (built per bucket)


def build_window_frames():
    """One shared frame mesh per (bucket, style) — instanced thousands of
    times, tiny memory footprint."""
    combos = [("punch_small", "punch_white"), ("punch_small", "punch_dark"),
              ("punch_mid", "punch_white"), ("punch_mid", "punch_dark"),
              ("curtain_mid", "curtain"), ("curtain_tall", "curtain"),
              ("shop_large", "shop"), ("punch_small", "landmark")]
    for bk, st in combos:
        mb = MB()
        _frame_geometry(mb, WINDOW_BUCKETS[bk], st)
        key = "%s|%s" % (bk, st)
        FRAME_MESHES[key] = mb.build_mesh("WI_Frame_%s_%s" % (bk, st))
        FRAME_STYLES[key] = st


class FacadePatches(object):
    """Collects window quads per (bucket, frame style); bakes one glass
    carrier mesh + one instanced frame child per group per building."""
    __slots__ = ("groups", "glass")

    def __init__(self, glass_primary):
        self.groups = {}                  # key -> list of quad tuples
        self.glass = glass_primary        # primary glass material name

    def add(self, bucket, style, cx, cy, cz, nx, ny, w=None, h=None):
        """One window: center (cx,cy,cz) on the wall plane, facade normal
        (nx,ny,0), window size (w,h) default from bucket."""
        b = WINDOW_BUCKETS[bucket]
        w = b["w"] if w is None else w
        h = b["h"] if h is None else h
        key = "%s|%s" % (bucket, style)
        self.groups.setdefault(key, []).append((cx, cy, cz, nx, ny, w, h))
        STATS["windows"] += 1

    def bake(self, building_name, collection, coll_inst, center):
        """Create carrier objects (glass quads) + frame child objects."""
        made = 0
        for key, quads in self.groups.items():
            bk, st = key.split("|")
            mb = MB()
            dark = "Facade_Glass_Dark"
            # quads with outward winding: U = Z x N
            for (cx, cy, cz, nx, ny, w, h) in quads:
                ux, uy = -ny, nx                     # U = Z x N  (width dir)
                ox = cx + nx * 0.005 - ux * w * 0.5  # offset 5mm off wall
                oy = cy + ny * 0.005 - uy * w * 0.5
                oz = cz - h * 0.5
                p0 = (ox, oy, oz)
                p1 = (ox + ux * w, oy + uy * w, oz)
                p2 = (ox + ux * w, oy + uy * w, oz + h)
                p3 = (ox, oy, oz + h)
                variant = dark if RNG.random() < 0.06 else self.glass
                mb.quad(p0, p1, p2, p3, variant)
            cname = "WI_Car_%s_%s" % (bk, building_name)
            me = mb.build_mesh(cname, pivot=(center[0], center[1], 0.0))
            ob = bpy.data.objects.new(cname, me)
            ob.location = (center[0], center[1], 0.0)
            coll_inst.objects.link(ob)
            # frame child — face-instanced on every glass quad
            fme = FRAME_MESHES.get(key)
            if fme is None:
                # graceful fallback to a compatible frame style
                if bk.startswith("curtain"):
                    fme = FRAME_MESHES.get("%s|curtain" % bk)
                else:
                    for stl in ("punch_dark", "punch_white", "curtain"):
                        fme = FRAME_MESHES.get("%s|%s" % (bk, stl))
                        if fme is not None:
                            break
                if fme is None:
                    print("[NYC] WARN: no frame mesh for %s" % key)
            if fme is not None:
                ch = bpy.data.objects.new("WI_Unit_%s_%s" % (bk, building_name), fme)
                ch.parent = ob
                ch.matrix_parent_inverse = Matrix.Identity(4)
                ch.matrix_basis = Matrix.Identity(4)
                coll_inst.objects.link(ch)
            ob.instance_type = 'FACES'
            ob.show_instancer_for_viewport = False
            ob.show_instancer_for_render = False
            STATS["carriers"] += 1
            STATS["window_polys"] += len(mb.f)
            STATS["frames_%s" % key] = (STATS.get("frames_%s" % key, 0)
                                        + len(quads))
            made += 1
        return made


def facade_windows(patches, bucket, style, x0, y0, z0, x1, y1, z1,
                   rows, cap=None):
    """Add a window grid to all four facades of a rect volume, staying within
    `cap` total windows by coarsening spacing / skipping rows.
    Returns number of windows added."""
    b = WINDOW_BUCKETS[bucket]
    fh = b["fh"]
    rows = max(0, rows)
    # per-row column counts on the 4 facades
    span_y = y1 - y0 - 0.7
    span_x = x1 - x0 - 0.7
    cols_y = max(0, int(span_y / b["spacing"])) if span_y >= b["spacing"] else 0
    cols_x = max(0, int(span_x / b["spacing"])) if span_x >= b["spacing"] else 0
    per_row = 2 * (cols_y + cols_x)
    if per_row == 0 or rows == 0:
        return 0
    if cap is not None and cap <= 0:
        return 0
    est = per_row * rows
    stride = 1
    if cap is not None and est > cap:
        # 1) widen the column spacing first (fewer, larger windows per floor
        #    keeps every floor glazed — looks far better than skipping floors)
        f = min(2.4, est / float(cap))
        if f > 1.0:
            cols_y = max(1, int(cols_y / f))
            cols_x = max(1, int(cols_x / f))
            per_row = 2 * (cols_y + cols_x)
        # 2) if still over the budget, skip rows (every 2nd/3rd floor)
        if per_row * rows > cap:
            stride = min(3, max(1, int(ceil(per_row * rows / float(cap)))))
        est = per_row * max(1, int(ceil(rows / float(stride))))
    count = 0
    for f in range(0, rows, stride):
        cz = z0 + f * fh + fh * 0.5
        if cz + b["h"] * 0.5 > z1 + 0.01:
            break
        if cols_y > 0:
            step = span_y / cols_y
            yy = y0 + 0.35 + step * 0.5
            for i in range(cols_y):
                patches.add(bucket, style, x0, yy, cz, -1.0, 0.0)
                patches.add(bucket, style, x1, yy, cz, 1.0, 0.0)
                count += 2
                yy += step
        if cols_x > 0:
            step = span_x / cols_x
            xx = x0 + 0.35 + step * 0.5
            for i in range(cols_x):
                patches.add(bucket, style, xx, y0, cz, 0.0, -1.0)
                patches.add(bucket, style, xx, y1, cz, 0.0, 1.0)
                count += 2
                xx += step
    return count


# ==============================================================================
#  6. BUILDING ARCHETYPES
# ==============================================================================

BRICKS = ["Brick_Red", "Brick_Brown", "Brick_Tan", "Brick_Gray"]
PUNCH_STYLES = ["punch_white", "punch_dark"]


def _roof_machinery(mb, x0, y0, x1, y1, z, detail, rng, big=False):
    """Parapet, bulkhead, HVAC units, water tank, antenna, dishes, pipes."""
    w, d = x1 - x0, y1 - y0
    cx, cy = (x0 + x1) * 0.5, (y0 + y1) * 0.5
    # parapet ring
    t = 0.28
    mb.ring_box(x0, y0, x1, y1, z, z + 0.85, t, "Concrete_Tower")
    roof = z + 0.05
    # gravel roof plane
    mb.box(x0, y0, roof, x1, y1, roof + 0.07, "Roof_Gravel")
    # stair bulkhead
    bw, bd = min(w * 0.34, 9.0), min(d * 0.30, 7.0)
    bx = x0 + w * 0.14
    by = y0 + d * 0.12
    mb.box(bx, by, roof, bx + bw, by + bd, roof + 3.1, "Concrete_Tower")
    mb.box(bx - 0.1, by + bd * 0.4, roof + 3.1, bx + bw + 0.1,
           by + bd * 0.4 + 0.7, roof + 3.25, "Metal_DarkPaint")
    # HVAC units
    n_h = 1 + int(rng.random() * 2 + 3.0 * detail * rng.random())
    for i in range(n_h):
        hw = 1.8 + rng.random() * 2.6
        hd = 1.6 + rng.random() * 2.0
        hx = rng.uniform(x0 + 1.0, max(x0 + 1.0, x1 - hw - 1.0))
        hy = rng.uniform(y0 + 1.0, max(y0 + 1.0, y1 - hd - 1.0))
        hz = roof + rng.uniform(0.0, 0.5)
        mb.box(hx, hy, hz, hx + hw, hy + hd, hz + 1.15, "Metal_Galvanized")
        mb.cyl(hx + hw * 0.5, hy + hd * 0.5, hz + 1.15, hz + 1.45,
               min(hw, hd) * 0.32, None, 8, "Metal_Galvanized")
    # pipes
    if detail > 0.6:
        for i in range(2):
            px = rng.uniform(x0 + 0.8, x1 - 0.8)
            py = rng.uniform(y0 + 0.8, y1 - 0.8)
            mb.tube([(px, py, roof), (px, py, roof + 1.4),
                     (px + rng.uniform(-1.5, 1.5), py + rng.uniform(-1.5, 1.5),
                      roof + 2.2)], 0.08, 5, "Metal_Galvanized")
    # antenna mast
    if rng.random() < 0.45 * min(detail + 0.3, 1.0):
        ax = rng.uniform(x0 + 0.9, x1 - 0.9)
        ay = rng.uniform(y0 + 0.9, y1 - 0.9)
        mast_h = 8.0 + rng.random() * 22.0
        mb.cyl(ax, ay, roof, roof + mast_h, 0.28, 0.10, 8, "Metal_Antenna")
        mb.box(ax - 1.2, ay - 0.05, roof + mast_h * 0.55, ax + 1.2,
               ay + 0.05, roof + mast_h * 0.55 + 0.1, "Metal_Antenna")
        mb.sphere(ax, ay, roof + mast_h + 0.35, 0.35, 0.35, 0.35, 8, 5, "Beacon_Red")
    # satellite dishes
    if rng.random() < 0.5 * detail:
        for i in range(1 + int(rng.random() * 2)):
            dx = rng.uniform(x0 + 1.0, x1 - 1.0)
            dy = rng.uniform(y0 + 1.0, y1 - 1.0)
            mb.box(dx, dy, roof, dx + 0.16, dy + 0.16, roof + 1.0, "Metal_Galvanized")
            mb.cyl(dx + 0.08, dy + 0.08, roof + 0.9, roof + 1.05,
                   0.75, None, 10, "Metal_White")   # dish approx


def _water_tank(mb, x, y, z):
    """Classic NYC wooden water tank on steel legs."""
    leg_h = 1.5
    for (lx, ly) in ((x - 1.3, y - 1.3), (x + 1.3, y - 1.3),
                     (x - 1.3, y + 1.3), (x + 1.3, y + 1.3)):
        mb.box(lx - 0.08, ly - 0.08, z, lx + 0.08, ly + 0.08, z + leg_h,
               "Metal_Galvanized")
    mb.cyl(x, y, z + leg_h, z + leg_h + 3.4, 2.15, 2.05, 12, "Wood_Tank")
    # conical roof + finial + pipes
    mb.cone(x, y, z + leg_h + 3.35, z + leg_h + 4.7, 2.25, 12, "Wood_Tank")
    mb.cyl(x, y, z + leg_h + 4.7, z + leg_h + 5.1, 0.07, 0.05, 6, "Metal_Galvanized")
    mb.tube([(x + 2.1, y, z), (x + 2.1, y, z + 1.2), (x + 2.1, y, z + 0.4)],
            0.09, 5, "Metal_Galvanized")
    # rim bands
    mb.cyl(x, y, z + leg_h + 0.35, z + leg_h + 0.5, 2.17, 2.17, 12, "Metal_Galvanized")
    mb.cyl(x, y, z + leg_h + 3.1, z + leg_h + 3.25, 2.07, 2.07, 12, "Metal_Galvanized")


def _fire_escape(mb, x0, y0, z0, width, floors, fh, out_sign):
    """Zig-zag fire escape on one street facade (thin steel members)."""
    depth = 0.95
    yw = y0 + out_sign * (depth * 0.5)      # platform centre line
    mat = "Metal_DarkPaint"
    for f in range(1, floors):
        z = z0 + f * fh + 0.02
        # platform
        mb.box(x0, yw - 0.32, z, x0 + width, yw + 0.32, z + 0.06, mat)
        # railing posts + rails
        for px in (x0, x0 + width):
            mb.box(px - 0.04, yw - 0.34, z, px + 0.04, yw + 0.34, z + 0.95, mat)
        mb.box(x0, yw + 0.30, z + 0.92, x0 + width, yw + 0.38, z + 1.0, mat)
        mb.box(x0, yw - 0.38, z + 0.92, x0 + width, yw - 0.30, z + 1.0, mat)
        # diagonal stair to the next platform (runs along facade + rises)
        z2 = z0 + (f + 1) * fh + 0.02
        dx = width * 0.55
        dz = z2 - z
        ln = sqrt(dx * dx + dz * dz)
        ang = math.atan2(dz, dx)
        midx, midy, midz = x0 + width * 0.5, yw, (z + z2) * 0.5
        m = (Matrix.Translation((midx, midy, midz)) @
             Matrix.Rotation(-ang, 4, 'Y'))
        m = m @ Matrix.Diagonal((ln, 1.0, 1.0, 1.0))
        mb.box(-0.5, -0.04, -0.05, 0.5, 0.04, 0.05, mat, matrix=m)
    # vertical ladder
    lx = x0 + width + 0.15
    for dx_ in (-0.25, 0.25):
        mb.box(lx + dx_ - 0.03, yw - 0.3, z0 + fh, lx + dx_ + 0.03,
               yw + 0.3, z0 + floors * fh + 1.0, mat)
    rungs = int((floors - 1) * fh / 0.45)
    for r in range(rungs):
        zr = z0 + fh + 0.45 * r
        mb.box(lx - 0.25, yw - 0.03, zr, lx + 0.25, yw + 0.03, zr + 0.05, mat)


def _billboard(mb, style_mat, x, y, z, w, h, nx, ny):
    """Emissive billboard on a facade (Times-Square flavour)."""
    ux, uy = -ny, nx                      # U = Z x N (facade tangent)
    # orientation: local X -> U (width), local Y -> +Z (height), local Z -> N
    rot = Matrix(((ux, 0.0, nx, 0.0),
                  (uy, 0.0, ny, 0.0),
                  (0.0, 1.0, 0.0, 0.0),
                  (0.0, 0.0, 0.0, 1.0)))
    m = Matrix.Translation((x + nx * 0.3, y + ny * 0.3, z)) @ rot
    m2 = m @ Matrix.Diagonal((w, h, 1.0, 1.0))
    mb.box(-0.5, -0.5, -0.08, 0.5, 0.5, 0.0, "Metal_DarkPaint", matrix=m2)
    m3 = m @ Matrix.Diagonal((w * 0.96, h * 0.9, 1.0, 1.0))
    mb.box(-0.5, -0.5, 0.0, 0.5, 0.5, 0.12, style_mat, matrix=m3)


def _podium_shopfront(patches, x0, y0, z0, x1, y1, floors=2):
    """Ground-floor storefront glazing around the podium."""
    return facade_windows(patches, "shop_large", "shop", x0, y0, z0,
                          x1, y1, z0 + floors * WINDOW_BUCKETS["shop_large"]["fh"],
                          rows=floors)


def _entrance_canopy(mb, x0, y0, x1, y1, z, side):
    """Entrance canopy + struts on the given side ('N','S','E','W')."""
    w = 4.5
    if side == 'S':
        mb.box(x0 + (x1 - x0) * 0.3, y0 - 3.2, z, x0 + (x1 - x0) * 0.3 + w,
               y0, z + 0.35, "Metal_DarkPaint")
        for k in (0.4, w - 0.4):
            mb.box(x0 + (x1 - x0) * 0.3 + k - 0.05, y0 - 3.0, z - 0.9,
                   x0 + (x1 - x0) * 0.3 + k + 0.05, y0 - 2.7, z, "Metal_DarkPaint")
    elif side == 'N':
        mb.box(x0 + (x1 - x0) * 0.3, y1, z, x0 + (x1 - x0) * 0.3 + w,
               y1 + 3.2, z + 0.35, "Metal_DarkPaint")
    elif side == 'W':
        mb.box(x0 - 3.2, y0 + (y1 - y0) * 0.3, z, x0,
               y0 + (y1 - y0) * 0.3 + w, z + 0.35, "Metal_DarkPaint")
    else:
        mb.box(x1, y0 + (y1 - y0) * 0.3, z, x1 + 3.2,
               y0 + (y1 - y0) * 0.3 + w, z + 0.35, "Metal_DarkPaint")


def _curtain_shell(mb, x0, y0, z0, x1, y1, z1, mat, fh=3.5):
    """Backing wall + per-floor spandrel bands + vertical fins."""
    mb.box(x0, y0, z0, x1, y1, z1, mat)
    bands = int((z1 - z0) / fh)
    if bands > 0:
        for f in range(1, bands + 1):
            z = z0 + f * fh - 0.33
            mb.box(x0, y0 - 0.03, z, x1, y0 + 0.03, z + 0.66, "Metal_DarkPaint")
            mb.box(x0, y1 - 0.03, z, x1, y1 + 0.03, z + 0.66, "Metal_DarkPaint")
            mb.box(x0 - 0.03, y0, z, x0 + 0.03, y1, z + 0.66, "Metal_DarkPaint")
            mb.box(x1 - 0.03, y0, z, x1 + 0.03, y1, z + 0.66, "Metal_DarkPaint")


def building_glass_tower(spec, mb, patches):
    """Modern glass curtain-wall tower with podium, setbacks, crown."""
    rng = spec["rng"]
    x0, y0, z0 = spec["x0"], spec["y0"], spec["z0"]
    x1, y1 = spec["x1"], spec["y1"]
    H = spec["height"]
    wall = "Concrete_Dark"
    glass = spec["glass"]
    # podium
    pod_h = WINDOW_BUCKETS["shop_large"]["fh"] * 2
    mb.box(x0 - 0.6, y0 - 0.6, z0, x1 + 0.6, y1 + 0.6, z0 + 0.35, "Stone_Limestone")
    mb.box(x0, y0, z0, x1, y1, z0 + pod_h, "Concrete_Tower")
    _podium_shopfront(patches, x0, y0, z0, x1, y1, floors=2)
    _entrance_canopy(mb, x0, y0, x1, y1, z0 + pod_h, rng.choice('NSWE'))
    # shaft tiers
    n_tiers = 1 + int(rng.random() * 3) if H > 60 else 1
    z = z0 + pod_h
    remaining = H - pod_h
    tx0, ty0, tx1, ty1 = x0, y0, x1, y1
    corner_anchor = rng.random() < 0.6     # anchor setbacks to a street corner
    total_rows = 0
    for t in range(n_tiers):
        frac = 1.0 if t == n_tiers - 1 else rng.uniform(0.35, 0.6)
        th = remaining * frac
        if th < 8.0:
            th = remaining
        bucket = spec.get("bucket", "curtain_mid")
        fh = WINDOW_BUCKETS[bucket]["fh"]
        _curtain_shell(mb, tx0, ty0, z, tx1, ty1, z + th, wall, fh=fh)
        # vertical fins
        spanx = tx1 - tx0
        spany = ty1 - ty0
        step = max(2.42 * 2, 4.8)
        nf = max(1, int(spanx / step))
        for i in range(1, nf):
            fx = tx0 + spanx * i / nf
            mb.box(fx - 0.07, ty0 + 0.01, z, fx + 0.07, ty0 + 0.2,
                   z + th, "Metal_DarkPaint")
            mb.box(fx - 0.07, ty1 - 0.2, z, fx + 0.07, ty1 - 0.01,
                   z + th, "Metal_DarkPaint")
        nf = max(1, int(spany / step))
        for i in range(1, nf):
            fy = ty0 + spany * i / nf
            mb.box(tx0 + 0.01, fy - 0.07, z, tx0 + 0.2, fy + 0.07,
                   z + th, "Metal_DarkPaint")
            mb.box(tx1 - 0.2, fy - 0.07, z, tx1 - 0.01, fy + 0.07,
                   z + th, "Metal_DarkPaint")
        # windows
        rows = int(th / fh)
        budget = max(0, spec["win_cap"] - patches_total(patches))
        got = facade_windows(patches, bucket, "curtain", tx0, ty0, z,
                             tx1, ty1, z + th, rows, cap=budget)
        total_rows += rows
        z += th
        remaining -= th
        if remaining < 8.0 or t == n_tiers - 1:
            break
        # setback: shrink footprint (corner- or centre-anchored)
        sx = rng.uniform(0.08, 0.22) * (tx1 - tx0)
        sy = rng.uniform(0.08, 0.22) * (ty1 - ty0)
        if corner_anchor:
            tx0 += sx; ty0 += sy          # anchored to the low street corner
        else:
            cx_ = (tx0 + tx1) * 0.5
            cy_ = (ty0 + ty1) * 0.5
            tx0, tx1 = cx_ - (tx1 - tx0 - sx) * 0.5, cx_ + (tx1 - tx0 - sx) * 0.5
            ty0, ty1 = cy_ - (ty1 - ty0 - sy) * 0.5, cy_ + (ty1 - ty0 - sy) * 0.5
        mb.ring_box(tx0, ty0, tx1, ty1, z, z + 1.0, 0.25, "Metal_DarkPaint")
        z += 1.0
    # roof machinery + crown
    _roof_machinery(mb, tx0, ty0, tx1, ty1, z, spec["detail"], rng)
    if rng.random() < 0.16:  # rooftop billboard
        _billboard(mb, rng.choice(["Billboard_Red", "Billboard_Cyan",
                                   "Billboard_White", "Billboard_Gold"]),
                   (tx0 + tx1) * 0.5, ty1, z + 10.0, 14.0, 7.0, 0.0, 1.0)


def building_artdeco(spec, mb, patches):
    """Setback 'wedding cake' tower with pilasters (Art Deco)."""
    rng = spec["rng"]
    x0, y0, z0, x1, y1, H = (spec["x0"], spec["y0"], spec["z0"],
                             spec["x1"], spec["y1"], spec["height"])
    wall = spec.get("wall", "Concrete_Tower")
    z = z0
    tx0, ty0, tx1, ty1 = x0, y0, x1, y1
    n_tiers = 3 + int(rng.random() * 3)
    remaining = H
    for t in range(n_tiers):
        frac = 1.0 if t == n_tiers - 1 else rng.uniform(0.3, 0.55)
        th = remaining * frac
        if th < 6.0:
            th = remaining
        mb.box(tx0, ty0, z, tx1, ty1, z + th, wall)
        # pilasters every ~2.8 m on each facade
        spanx, spany = tx1 - tx0, ty1 - ty0
        npx = max(1, int(spanx / 2.8))
        for i in range(npx + 1):
            px = tx0 + spanx * i / max(1, npx) - 0.16
            mb.box(px, ty0 - 0.16, z, px + 0.32, ty0 + 0.02, z + th, wall)
            mb.box(px, ty1 - 0.02, z, px + 0.32, ty1 + 0.16, z + th, wall)
        npy = max(1, int(spany / 2.8))
        for i in range(npy + 1):
            py = ty0 + spany * i / max(1, npy) - 0.16
            mb.box(tx0 - 0.16, py, z, tx0 + 0.02, py + 0.32, z + th, wall)
            mb.box(tx1 - 0.02, py, z, tx1 + 0.16, py + 0.32, z + th, wall)
        bucket = spec.get("bucket", "punch_mid")
        fh = WINDOW_BUCKETS[bucket]["fh"]
        rows = int(th / fh)
        budget = max(0, spec["win_cap"] - patches_total(patches))
        facade_windows(patches, bucket, spec.get("pstyle", "punch_dark"),
                       tx0, ty0, z, tx1, ty1, z + th, rows, cap=budget)
        # tier cornice
        mb.ring_box(tx0, ty0, tx1, ty1, z + th, z + th + 0.9, 0.5, wall)
        z += th + 0.9
        remaining -= th + 0.9
        if remaining < 6.0:
            break
        sx = rng.uniform(0.14, 0.26) * spanx
        sy = rng.uniform(0.14, 0.26) * spany
        if rng.random() < 0.5:
            tx0 += sx * 0.5; tx1 -= sx * 0.5
            ty0 += sy * 0.5; ty1 -= sy * 0.5
        else:
            tx0 += sx; ty1 -= sy
    # crown: stepped cap + optional copper pyramid
    cz = z
    mb.box(tx0, ty0, cz, tx1, ty1, cz + 2.2, wall)
    mb.ring_box(tx0, ty0, tx1, ty1, cz + 2.2, cz + 3.0, 0.4, wall)
    if rng.random() < 0.5:
        mb.cone((tx0 + tx1) * 0.5, (ty0 + ty1) * 0.5, cz + 3.0, cz + 8.0,
                (tx1 - tx0) * 0.55, 4, "Copper_Patina", smooth=False)
    _roof_machinery(mb, tx0, ty0, tx1, ty1, cz + 2.2, spec["detail"], rng)


def building_brick(spec, mb, patches):
    """Walk-up brick tenement: cornice, fire escape, water tank."""
    rng = spec["rng"]
    x0, y0, z0, x1, y1, H = (spec["x0"], spec["y0"], spec["z0"],
                             spec["x1"], spec["y1"], spec["height"])
    wall = spec["wall"]
    fh = 3.2
    mb.box(x0, y0, z0, x1, y1, z0 + H, wall)
    # string course every 2 floors
    if spec["detail"] > 0.6:
        for f in range(2, int(H / fh), 2):
            z = z0 + f * fh
            mb.box(x0 - 0.04, y0 - 0.04, z, x1 + 0.04, y0 + 0.04, z + 0.1, wall)
            mb.box(x0 - 0.04, y1 - 0.04, z, x1 + 0.04, y1 + 0.04, z + 0.1, wall)
            mb.box(x0 - 0.04, y0 - 0.04, z, x0 + 0.04, y1 + 0.04, z + 0.1, wall)
            mb.box(x1 - 0.04, y0 - 0.04, z, x1 + 0.04, y1 + 0.04, z + 0.1, wall)
    # cornice + parapet
    mb.box(x0 - 0.55, y0 - 0.55, z0 + H, x1 + 0.55, y1 + 0.55,
           z0 + H + 0.42, "Brick_Gray")
    mb.ring_box(x0, y0, x1, y1, z0 + H + 0.42, z0 + H + 0.95, 0.22, wall)
    # windows
    rows = int((H - 1.0) / fh)
    facade_windows(patches, "punch_small", spec.get("pstyle", "punch_white"),
                   x0, y0, z0 + 1.0, x1, y1, z0 + H - 0.4, rows,
                   cap=spec["win_cap"])
    # fire escape on street facade
    if spec["detail"] > 0.55:
        fw = min(x1 - x0 - 2.0, 9.0)
        _fire_escape(mb, x0 + 0.6, y1, z0 + 0.3, fw, rows, fh, 1)
    # roof
    z = z0 + H + 0.95
    mb.box(x0, y0, z, x1, y1, z + 0.07, "Roof_Bitumen")
    mb.box(x0 + 0.6, y0 + 0.6, z, x0 + 4.2, y0 + 3.4, z + 2.6, wall)  # bulkhead
    if rng.random() < 0.75:
        _water_tank(mb, x1 - 2.6, y1 - 2.6, z)
    if rng.random() < 0.35 * spec["detail"]:
        _water_tank(mb, x0 + 2.6, y1 - 2.6, z)
    _roof_machinery(mb, x0, y0, x1, y1, z + 0.07, spec["detail"] * 0.5, rng)


def building_concrete_midrise(spec, mb, patches):
    """Residential/office midrise with per-floor balcony system."""
    rng = spec["rng"]
    x0, y0, z0, x1, y1, H = (spec["x0"], spec["y0"], spec["z0"],
                             spec["x1"], spec["y1"], spec["height"])
    wall = spec["wall"]
    mb.box(x0, y0, z0, x1, y1, z0 + H, wall)
    # ground floor shopfront around the base
    _podium_shopfront(patches, x0, y0, z0, x1, y1, floors=1)
    fh = 3.2
    rows = int((H - 4.4) / fh)
    budget = max(0, spec["win_cap"] - patches_total(patches))
    facade_windows(patches, "punch_mid", spec.get("pstyle", "punch_dark"),
                   x0, y0, z0 + 4.4, x1, y1, z0 + H - 0.5, rows, cap=budget)
    # balconies along both Y facades
    if spec["detail"] > 0.4:
        for f in range(1, rows, 1 if spec["detail"] > 0.8 else 2):
            z = z0 + 4.4 + f * fh
            for (yy, sgn) in ((y0, -1), (y1, 1)):
                bx0, bx1 = x0 + 0.4, x1 - 0.4
                # bay segmentation
                nseg = max(1, int((bx1 - bx0) / 4.0))
                for s in range(nseg):
                    sx0 = bx0 + (bx1 - bx0) * s / nseg + 0.15
                    sx1 = bx0 + (bx1 - bx0) * (s + 1) / nseg - 0.15
                    if sx1 - sx0 < 1.2:
                        continue
                    mb.box(sx0, yy + sgn * 0.0, z, sx1, yy + sgn * 1.35,
                           z + 0.16, "Concrete_Tower")
                    mb.box(sx0, yy + sgn * 1.25, z, sx1, yy + sgn * 1.35,
                           z + 1.0, "Facade_Glass_Dark")
    # roof
    z = z0 + H
    mb.box(x0, y0, z, x1, y1, z + 0.07, "Roof_Gravel")
    _roof_machinery(mb, x0, y0, x1, y1, z, spec["detail"], rng)
    if rng.random() < 0.4:
        _water_tank(mb, (x0 + x1) * 0.5, (y0 + y1) * 0.5, z)


def building_warehouse(spec, mb, patches):
    """Low industrial / big-box with roof gear and loading dock."""
    rng = spec["rng"]
    x0, y0, z0, x1, y1, H = (spec["x0"], spec["y0"], spec["z0"],
                             spec["x1"], spec["y1"], spec["height"])
    wall = spec["wall"]
    mb.box(x0, y0, z0, x1, y1, z0 + H, wall)
    rows = int(H / 4.2)
    facade_windows(patches, "punch_mid", "punch_dark", x0, y0, z0,
                   x1, y1, z0 + H, max(1, rows), cap=spec["win_cap"])
    # loading dock
    mb.box(x0 + 2.0, y1, z0, x0 + 9.0, y1 + 1.2, z0 + 1.3, "Concrete_Dark")
    # roof: big HVAC + pipes + parapet
    mb.ring_box(x0, y0, x1, y1, z0 + H, z0 + H + 0.8, 0.25, "Concrete_Dark")
    mb.box(x0, y0, z0 + H, x1, y1, z0 + H + 0.06, "Roof_Bitumen")
    n_h = 2 + int(rng.random() * 4 * spec["detail"])
    for i in range(n_h):
        hw = 2.5 + rng.random() * 3.5
        hx = rng.uniform(x0 + 1, x1 - hw - 1)
        hy = rng.uniform(y0 + 1, y1 - hw - 1)
        mb.box(hx, hy, z0 + H, hx + hw, hy + hw * 0.7, z0 + H + 1.7,
               "Metal_Galvanized")
        mb.cyl(hx + hw / 2, hy + hw * 0.35, z0 + H + 1.7, z0 + H + 2.1,
               hw * 0.3, None, 8, "Metal_Galvanized")
    _roof_machinery(mb, x0, y0, x1, y1, z0 + H, spec["detail"], rng)


# ---- landmarks ----------------------------------------------------------------

def landmark_empire(spec, mb, patches):
    """Empire-State-style stepped art deco tower with spire."""
    rng = spec["rng"]
    x0, y0, z0, x1, y1 = spec["x0"], spec["y0"], spec["z0"], spec["x1"], spec["y1"]
    H = spec["height"]
    z = z0
    tx0, ty0, tx1, ty1 = x0, y0, x1, y1
    tiers = [(1.0, 0.16), (0.84, 0.16), (0.70, 0.14), (0.58, 0.14),
             (0.47, 0.12), (0.36, 0.10), (0.26, 0.10), (0.17, 0.08)]
    used = 0.0
    for k, (f, hf) in enumerate(tiers):
        th = H * hf
        mb.box(tx0, ty0, z, tx1, ty1, z + th, "Concrete_Tower")
        # pilasters
        spanx, spany = tx1 - tx0, ty1 - ty0
        for i in range(int(spanx / 2.9) + 1):
            px = tx0 + spanx * i / max(1, int(spanx / 2.9)) - 0.18
            mb.box(px, ty0 - 0.2, z, px + 0.36, ty0, z + th, "Concrete_Tower")
            mb.box(px, ty1, z, px + 0.36, ty1 + 0.2, z + th, "Concrete_Tower")
        for i in range(int(spany / 2.9) + 1):
            py = ty0 + spany * i / max(1, int(spany / 2.9)) - 0.18
            mb.box(tx0 - 0.2, py, z, tx0, py + 0.36, z + th, "Concrete_Tower")
            mb.box(tx1, py, z, tx1 + 0.2, py + 0.36, z + th, "Concrete_Tower")
        rows = int(th / 3.5)
        facade_windows(patches, "punch_small", "landmark",
                       tx0, ty0, z, tx1, ty1, z + th, rows)
        mb.ring_box(tx0, ty0, tx1, ty1, z + th, z + th + 1.1, 0.5, "Concrete_Tower")
        z += th + 1.1
        used += hf
        shrink = tiers[min(k + 1, len(tiers) - 1)][0] / f
        cx, cy = (tx0 + tx1) / 2, (ty0 + ty1) / 2
        nw, nd = (tx1 - tx0) * shrink, (ty1 - ty0) * shrink
        tx0, tx1 = cx - nw / 2, cx + nw / 2
        ty0, ty1 = cy - nd / 2, cy + nd / 2
    # spire
    cx, cy = (tx0 + tx1) / 2, (ty0 + ty1) / 2
    mb.box(tx0, ty0, z, tx1, ty1, z + 8.0, "Concrete_Tower")
    mb.cyl(cx, cy, z + 8.0, z + 48.0, 2.2, 0.5, 10, "Metal_Antenna")
    mb.cone(cx, cy, z + 48.0, z + 62.0, 0.55, 8, "Metal_Antenna")
    mb.sphere(cx, cy, z + 62.4, 0.6, 0.6, 0.6, 8, 5, "Beacon_Red")
    # observation-deck roof gear around the spire base
    _roof_machinery(mb, tx0, ty0, tx1, ty1, z, spec["detail"] * 0.5, rng)



def landmark_chrysler(spec, mb, patches):
    """Chrysler-style tower with radiant metal crown + needle."""
    rng = spec["rng"]
    x0, y0, z0, x1, y1 = spec["x0"], spec["y0"], spec["z0"], spec["x1"], spec["y1"]
    H = spec["height"]
    z = z0
    tx0, ty0, tx1, ty1 = x0, y0, x1, y1
    for (f, hf) in [(1.0, 0.45), (0.8, 0.3)]:
        th = H * hf
        mb.box(tx0, ty0, z, tx1, ty1, z + th, "Concrete_Tower")
        rows = int(th / 3.5)
        facade_windows(patches, "punch_mid", "punch_dark", tx0, ty0, z,
                       tx1, ty1, z + th, rows)
        mb.ring_box(tx0, ty0, tx1, ty1, z + th, z + th + 1.0, 0.4, "Concrete_Tower")
        z += th + 1.0
        cx, cy = (tx0 + tx1) / 2, (ty0 + ty1) / 2
        tx0, tx1 = cx - (tx1 - tx0) * 0.4, cx + (tx1 - tx0) * 0.4
        ty0, ty1 = cy - (ty1 - ty0) * 0.4, cy + (ty1 - ty0) * 0.4
    # crown: stacked octagon tiers with radiating fins
    cx, cy = (tx0 + tx1) / 2, (ty0 + ty1) / 2
    r = (tx1 - tx0) * 0.5
    cz = z
    for k in range(7):
        rh = 7.2
        mb.cyl(cx, cy, cz, cz + rh, r, r * 0.82, 8, "Metal_White")
        for a in range(8):
            ang = 2.0 * math.pi * a / 8
            fx, fy = cx + r * cos(ang) * 1.02, cy + r * sin(ang) * 1.02
            m = (Matrix.Translation((fx, fy, cz + rh * 0.5)) @
                 Matrix.Rotation(-ang, 4, 'Z'))
            m = m @ Matrix.Diagonal((r * 0.6, 1.0, rh * 1.2, 1.0))
            mb.box(-0.5, -0.5, -0.5, 0.5, 0.5, 0.5, "Metal_White", matrix=m)
        cz += rh
        r *= 0.78
    mb.cyl(cx, cy, cz, cz + 26.0, 0.35, 0.08, 8, "Metal_Antenna")
    mb.cone(cx, cy, cz + 26.0, cz + 34.0, 0.4, 6, "Metal_Antenna")


def landmark_supertall(spec, mb, patches):
    """Slim modern supertall glass shard with antenna."""
    rng = spec["rng"]
    x0, y0, z0, x1, y1, H = (spec["x0"], spec["y0"], spec["z0"],
                             spec["x1"], spec["y1"], spec["height"])
    pod_h = 8.4
    mb.box(x0 - 0.5, y0 - 0.5, z0, x1 + 0.5, y1 + 0.5, z0 + 0.3, "Stone_Limestone")
    mb.box(x0, y0, z0, x1, y1, z0 + pod_h, "Concrete_Tower")
    _podium_shopfront(patches, x0, y0, z0, x1, y1, floors=2)
    z = z0 + pod_h
    tx0, ty0, tx1, ty1 = x0, y0, x1, y1
    for (f, hf) in [(1.0, 0.42), (0.86, 0.32), (0.72, 0.26)]:
        th = (H - pod_h) * hf
        _curtain_shell(mb, tx0, ty0, z, tx1, ty1, z + th, "Concrete_Dark", fh=3.9)
        rows = int(th / 3.9)
        facade_windows(patches, "curtain_tall", "curtain", tx0, ty0, z,
                       tx1, ty1, z + th, rows)
        mb.ring_box(tx0, ty0, tx1, ty1, z + th, z + th + 0.9, 0.3, "Metal_DarkPaint")
        z += th + 0.9
        cx, cy = (tx0 + tx1) / 2, (ty0 + ty1) / 2
        tx0, tx1 = cx - (tx1 - tx0) * 0.42, cx + (tx1 - tx0) * 0.42
        ty0, ty1 = cy - (ty1 - ty0) * 0.42, cy + (ty1 - ty0) * 0.42
    _roof_machinery(mb, tx0, ty0, tx1, ty1, z, spec["detail"], rng)
    cx, cy = (tx0 + tx1) / 2, (ty0 + ty1) / 2
    mb.cyl(cx, cy, z, z + 68.0, 0.55, 0.12, 8, "Metal_Antenna")
    mb.sphere(cx, cy, z + 68.4, 0.7, 0.7, 0.7, 8, 5, "Beacon_Red")


ARCHETYPES = {
    "glass_tower": building_glass_tower,
    "artdeco": building_artdeco,
    "brick": building_brick,
    "concrete_midrise": building_concrete_midrise,
    "warehouse": building_warehouse,
}


# ==============================================================================
#  7. CITY LAYOUT  —  districts, blocks, lots
# ==============================================================================

def compute_layout(preset):
    bx, by = preset["blocks"]
    CITY["bx"], CITY["by"] = bx, by
    CITY["x0"] = MARGIN
    CITY["x1"] = MARGIN + AV_W + (bx - 1) * PITCH_X + BLOCK_X + 2 * SW_W + AV_W / 2
    CITY["y0"] = MARGIN
    CITY["y1"] = MARGIN + ST_W + (by - 1) * PITCH_Y + BLOCK_Y + 2 * SW_W + ST_W / 2
    CITY["cx"] = (CITY["x0"] + CITY["x1"]) * 0.5
    CITY["cy"] = (CITY["y0"] + CITY["y1"]) * 0.5
    CITY["size"] = max(CITY["x1"] - CITY["x0"], CITY["y1"] - CITY["y0"])
    # park region (upper middle, Central-Park-like)
    park_r0 = int(by * 0.56)
    park_r1 = min(park_r0 + 3, by - 1)
    park_c0 = int(bx * 0.42)
    park_c1 = min(park_c0 + 2, bx - 1)
    CITY["park_blocks"] = set()
    if ARGS["park"]:
        for j in range(park_r0, park_r1 + 1):
            for i in range(park_c0, park_c1 + 1):
                CITY["park_blocks"].add((i, j))
    # landmark lots
    CITY["landmark_blocks"] = {
        "empire": (int(bx * 0.52), int(by * 0.30)),
        "chrysler": (int(bx * 0.60), int(by * 0.42)),
        "supertall": (int(bx * 0.30), int(by * 0.10)),
    }


def av_x(k):
    return MARGIN + AV_W / 2 + k * PITCH_X


def st_y(k):
    return MARGIN + ST_W / 2 + k * PITCH_Y


def block_rect(i, j):
    """Sidewalk-ring rect (outer) of block (i,j)."""
    x0 = MARGIN + AV_W + i * PITCH_X
    y0 = MARGIN + ST_W + j * PITCH_Y
    return x0, y0, x0 + BLOCK_X + 2 * SW_W, y0 + BLOCK_Y + 2 * SW_W


def district_of(j):
    by = CITY["by"]
    yf = (j + 0.5) / by
    if yf < 0.17:
        return "Downtown"
    if yf < 0.30:
        return "Civic"
    if yf < 0.56:
        return "Midtown"
    if yf < 0.80:
        return "Parkside"
    return "Uptown"


DISTRICTS = ["Downtown", "Civic", "Midtown", "Parkside", "Uptown"]

DIST_WEIGHTS = {
    "Downtown": [("glass_tower", 40), ("artdeco", 14), ("concrete_midrise", 16),
                 ("brick", 10), ("supertall_sliver", 12), ("warehouse", 8)],
    "Civic":     [("brick", 34), ("concrete_midrise", 34), ("glass_tower", 16),
                  ("artdeco", 16)],
    "Midtown":   [("glass_tower", 38), ("artdeco", 24), ("concrete_midrise", 24),
                  ("brick", 14)],
    "Parkside":  [("brick", 40), ("concrete_midrise", 36), ("glass_tower", 24)],
    "Uptown":    [("brick", 52), ("concrete_midrise", 30), ("glass_tower", 8),
                  ("warehouse", 10)],
}


def _weighted_choice(rng, pairs):
    tot = sum(w for _, w in pairs)
    r = rng.random() * tot
    for k, w in pairs:
        r -= w
        if r <= 0:
            return k
    return pairs[-1][0]


def _height_for(rng, district, preset):
    u = rng.random()
    if district == "Downtown":
        if u < 0.10:
            return rng.uniform(240, 380)      # supertall cluster
        if u < 0.42:
            return rng.uniform(120, 240)
        return rng.uniform(48, 120)
    if district == "Civic":
        return rng.uniform(18, 62)
    if district == "Midtown":
        if u < 0.14:
            return rng.uniform(140, 220)
        return rng.uniform(45, 140)
    if district == "Parkside":
        return rng.uniform(20, 90)
    return rng.uniform(14, 68)                # Uptown


def generate_building(lot, district, preset, scale, bidx):
    """Create one building (shell mesh + window carriers)."""
    rng = random.Random(ARGS["seed"] * 100003 + bidx)
    x0, y0, x1, y1 = lot
    w, d = x1 - x0, y1 - y0
    H = _height_for(rng, district, preset)
    arch = _weighted_choice(rng, DIST_WEIGHTS[district])
    if arch == "supertall_sliver":
        arch = "glass_tower"
        H = max(H, rng.uniform(260, 430))
    # special: very small lots get brick no matter what
    if w < 22 or d < 24:
        arch = rng.choice(["brick", "concrete_midrise"])
        H = min(H, 70.0)
    glass = RNG.choice(GLASS_VARIANTS)
    spec = dict(x0=x0, y0=y0, x1=x1, y1=y1, z0=Z_LOT, height=H,
                rng=rng, glass=glass, detail=min(1.5, preset["detail"] * scale),
                wall=rng.choice(BRICKS) if arch == "brick" else
                      rng.choice(["Concrete_Tower", "Concrete_Light"]),
                bucket="curtain_tall" if H > 160 else
                      ("curtain_mid" if H > 60 else "curtain_mid"),
                pstyle=rng.choice(PUNCH_STYLES))
    if arch == "glass_tower":
        spec["bucket"] = "curtain_tall" if H > 120 else "curtain_mid"
    elif arch == "artdeco":
        spec["bucket"] = "punch_mid"
    elif arch == "brick":
        spec["bucket"] = "punch_small"
        spec["pstyle"] = rng.choice(["punch_white", "punch_dark"])
    elif arch == "concrete_midrise":
        spec["bucket"] = "punch_mid"
    elif arch == "warehouse":
        spec["bucket"] = "punch_mid"

    # window budget for this building (landmarks get much more)
    cap = int(preset["cap"] * scale)
    cap *= {"glass_tower": 1, "artdeco": 1, "brick": 1, "concrete_midrise": 1,
            "warehouse": 1}.get(arch, 1)
    spec["win_cap"] = cap

    fn = ARCHETYPES[arch]
    mb = MB()
    patches = FacadePatches(glass)
    try:
        fn(spec, mb, patches)
    except Exception:
        print("[NYC] WARN: building %s (%s) failed:\n%s" %
              (bidx, arch, traceback.format_exc()))
        return False
    bname = "BLD_%s_%s_%04d" % (district, arch, bidx)
    cx, cy = (x0 + x1) * 0.5, (y0 + y1) * 0.5
    dist_coll = COLL.get("NYC_%s" % district, COLL["NYC_Midtown"])
    ob = mb.build_object(bname, dist_coll, pivot=(cx, cy, 0.0))
    if ob is None:
        return False
    patches.bake(bname, dist_coll, COLL["NYC_Facade_Instances"], (cx, cy))
    STATS["buildings"] += 1
    STATS["archetypes"][arch] = STATS["archetypes"].get(arch, 0) + 1
    STATS["districts"][district] = STATS["districts"].get(district, 0) + 1
    return True


def generate_lots(rng, x0, y0, x1, y1, district, preset, scale, bidx_start):
    """Subdivide one block interior into lots; fill with buildings/specials."""
    w = x1 - x0
    d = y1 - y0
    # rows along Y, cols along X
    n_rows = 2 if d < 120 else rng.choice([2, 3])
    n_cols = 3 if w < 80 else rng.choice([2, 3])
    if district in ("Downtown",) and rng.random() < 0.30 and w > 70:
        n_cols = 2          # full-width tower lots
    made = 0
    idx = bidx_start
    y = y0
    for r in range(n_rows):
        yd = d / n_rows
        x = x0
        for c in range(n_cols):
            xd = w / n_cols
            # small inset
            lx0, ly0 = x + 0.6, y + 0.6
            lx1, ly1 = x + xd - 0.6, y + yd - 0.6
            if lx1 - lx0 < 14 or ly1 - ly0 < 16:
                x += xd
                continue
            roll = rng.random()
            if roll < 0.05:                       # plaza
                generate_plaza(lx0, ly0, lx1, ly1, rng, preset)
                STATS["plazas"] += 1
            elif roll < 0.085:                    # parking lot
                generate_parking(lx0, ly0, lx1, ly1, rng, preset)
                STATS["parking"] += 1
            elif rng.random() < preset["fill"] * scale:
                if generate_building((lx0, ly0, lx1, ly1), district,
                                     preset, scale, idx):
                    made += 1
                    idx += 1
            x += xd
        y += yd
    STATS["lots"] += n_rows * n_cols
    return made, idx


def generate_plaza(x0, y0, x1, y1, rng, preset):
    mb = MB()
    mb.box(x0, y0, Z_LOT - 0.05, x1, y1, Z_LOT, "Concrete_Light")
    # planters + trees + sculpture
    for k in range(2):
        px = rng.uniform(x0 + 2, x1 - 8)
        py = rng.uniform(y0 + 2, y1 - 8)
        mb.box(px, py, Z_LOT, px + 6, py + 6, Z_LOT + 0.7, "Concrete_Tower")
        mb.box(px + 0.3, py + 0.3, Z_LOT + 0.7, px + 5.7, py + 5.7,
               Z_LOT + 1.0, "Dirt_Earth")
    mb.box((x0 + x1) / 2 - 1.5, (y0 + y1) / 2 - 1.5, Z_LOT,
           (x0 + x1) / 2 + 1.5, (y0 + y1) / 2 + 1.5, Z_LOT + 5.0, "Metal_White")
    mb.box((x0 + x1) / 2 - 0.6, (y0 + y1) / 2 - 0.6, Z_LOT + 5.0,
           (x0 + x1) / 2 + 0.6, (y0 + y1) / 2 + 0.6, Z_LOT + 6.4, "Metal_Bronze")
    mb.build_object("PLAZA_%d" % int(rng.random() * 1e6), COLL["NYC_Streets"])


def generate_parking(x0, y0, x1, y1, rng, preset):
    mb = MB()
    mb.box(x0, y0, Z_LOT - 0.05, x1, y1, Z_LOT, "Asphalt_Road")
    # painted stalls
    n = int((x1 - x0) / 2.7)
    for i in range(n + 1):
        px = x0 + 2.7 * i
        if px + 0.12 < x1:
            mb.box(px, y0 + 1.0, Z_LOT, px + 0.12, y1 - 1.0, Z_LOT + 0.012,
                   "Mark_White")
    mb.build_object("PARKINGLOT_%d" % int(rng.random() * 1e6), COLL["NYC_Streets"])


def generate_block(i, j, preset, scale, bidx):
    """Sidewalk + curb + lot slab + buildings for one block."""
    rng = random.Random(ARGS["seed"] * 7919 + i * 331 + j * 7)
    x0, y0, x1, y1 = block_rect(i, j)
    mb = MB()
    # interior lot slab
    mb.box(x0 + SW_W, y0 + SW_W, 0.0, x1 - SW_W, y1 - SW_W, Z_LOT, "Concrete_Lot")
    # sidewalk ring (curb sides show)
    mb.box(x0, y0, 0.0, x1, y0 + SW_W, Z_SWALK, "Concrete_Light")
    mb.box(x0, y1 - SW_W, 0.0, x1, y1, Z_SWALK, "Concrete_Light")
    mb.box(x0, y0 + SW_W, 0.0, x0 + SW_W, y1 - SW_W, Z_SWALK, "Concrete_Light")
    mb.box(x1 - SW_W, y0 + SW_W, 0.0, x1, y1 - SW_W, Z_SWALK, "Concrete_Light")
    mb.build_object("SIDEWALK_R%dC%d" % (j, i), COLL["NYC_Streets"],
                    pivot=((x0 + x1) / 2, (y0 + y1) / 2, 0.0))
    # lots
    if (i, j) in CITY["park_blocks"]:
        return bidx
    for key, (li, lj) in CITY["landmark_blocks"].items():
        if (li, lj) == (i, j):
            generate_landmark(key, i, j, preset, scale, bidx)
            return bidx + 1
    district = district_of(j)
    if district == "Parkside" and (i, j) not in CITY["park_blocks"]:
        district = "Parkside"
    made, bidx = generate_lots(rng, x0 + SW_W, y0 + SW_W, x1 - SW_W, y1 - SW_W,
                               district, preset, scale, bidx)
    return bidx


def generate_landmark(key, i, j, preset, scale, bidx):
    rng = random.Random(ARGS["seed"] * 104729 + bidx)
    x0, y0, x1, y1 = block_rect(i, j)
    # landmark occupies a centred ~60x72 footprint
    w, d = min(62, (x1 - x0) - 2 * SW_W - 8), min(74, (y1 - y0) - 2 * SW_W - 8)
    lx0 = (x0 + x1) / 2 - w / 2
    ly0 = (y0 + y1) / 2 - d / 2
    spec = dict(x0=lx0, y0=ly0, x1=lx0 + w, y1=ly0 + d, z0=Z_LOT,
                rng=rng, glass="Facade_Glass_Teal",
                detail=min(1.5, preset["detail"] * scale),
                wall="Concrete_Tower", bucket="punch_small",
                win_cap=int(preset["cap"] * scale * 4))
    fns = dict(empire=(landmark_empire, 336.0),
               chrysler=(landmark_chrysler, 252.0),
               supertall=(landmark_supertall, 408.0))
    fn, H = fns[key]
    spec["height"] = H * (0.9 + 0.2 * rng.random())
    mb = MB()
    patches = FacadePatches("Facade_Glass_Teal")
    fn(spec, mb, patches)
    name = "LMK_%s_Analog" % key.capitalize()
    cx, cy = (lx0 + lx0 + w) / 2, (ly0 + ly0 + d) / 2
    mb.build_object(name, COLL["NYC_Landmarks"], pivot=(cx, cy, 0.0))
    patches.bake(name, COLL["NYC_Landmarks"], COLL["NYC_Facade_Instances"],
                 (cx, cy))
    STATS["buildings"] += 1
    STATS["landmark"] += 1
    STATS["archetypes"]["landmark_" + key] = 1
    # fill remaining block edges with small brick walk-ups
    generate_lots(rng, x0 + SW_W, y0 + SW_W, lx0 - 1.5, y1 - SW_W,
                  "Midtown", preset, scale, bidx + 1)
    generate_lots(rng, lx0 + w + 1.5, y0 + SW_W, x1 - SW_W, y1 - SW_W,
                  "Midtown", preset, scale, bidx + 40)
    generate_lots(rng, lx0, ly0 + d + 1.5, lx0 + w, y1 - SW_W,
                  "Midtown", preset, scale, bidx + 80)
    generate_lots(rng, lx0, y0 + SW_W, lx0 + w, ly0 - 1.5,
                  "Midtown", preset, scale, bidx + 120)


# ==============================================================================
#  8. STREETS, ROADS & MARKINGS
# ==============================================================================

def generate_streets(preset, scale):
    bx, by = CITY["bx"], CITY["by"]
    x0c, x1c, y0c, y1c = CITY["x0"], CITY["x1"], CITY["y0"], CITY["y1"]
    detail = preset["detail"]
    # ---- avenues (run N-S, along Y) ----
    for k in range(bx + 1):
        ax = av_x(k)
        mb = MB()
        mb.box(ax - AV_W / 2, y0c - 40.0, 0.0, ax + AV_W / 2, y1c + 40.0,
               Z_ROAD, "Asphalt_Road")
        # double yellow centre line
        mb.box(ax - 0.22, y0c - 40, Z_ROAD, ax - 0.08, y1c + 40, Z_ROAD + 0.012,
               "Mark_Yellow")
        mb.box(ax + 0.08, y0c - 40, Z_ROAD, ax + 0.22, y1c + 40, Z_ROAD + 0.012,
               "Mark_Yellow")
        # lane dashes
        for lx in (ax - AV_W * 0.26, ax + AV_W * 0.26):
            yy = y0c - 30
            while yy < y1c + 30:
                mb.box(lx - 0.09, yy, Z_ROAD, lx + 0.09, yy + 2.8,
                       Z_ROAD + 0.012, "Mark_White")
                yy += 9.5
        # crosswalks at streets
        xstep = preset["xwalk"]
        for sj in range(0, by + 1, xstep):
            sy = st_y(sj)
            for side in (-1, 1):
                zy = sy + side * (ST_W / 2 + 1.6)
                sx = ax - AV_W / 2 + 1.0
                while sx < ax + AV_W / 2 - 0.8:
                    mb.box(sx, zy - 1.3, Z_ROAD, sx + 0.55, zy + 1.3,
                           Z_ROAD + 0.012, "Mark_White")
                    sx += 1.15
        mb.build_object("ROAD_AV_%02d" % k, COLL["NYC_Streets"],
                        pivot=(ax, CITY["cy"], 0.0))
    # ---- streets (run E-W, along X) ----
    for k in range(by + 1):
        sy = st_y(k)
        mb = MB()
        mb.box(x0c - 40.0, sy - ST_W / 2, 0.0, x1c + 40.0, sy + ST_W / 2,
               Z_ROAD, "Asphalt_Road")
        # dashed centre line
        xx = x0c - 35
        while xx < x1c + 35:
            mb.box(xx, sy - 0.07, Z_ROAD, xx + 2.6, sy + 0.07, Z_ROAD + 0.012,
                   "Mark_Yellow")
            xx += 8.0
        # crosswalks at avenues
        for ak in range(0, bx + 1, max(1, xstep)):
            axx = av_x(ak)
            for side in (-1, 1):
                zx = axx + side * (AV_W / 2 + 1.6)
                zy = sy - ST_W / 2 + 0.8
                while zy < sy + ST_W / 2 - 0.6:
                    mb.box(zx - 1.2, zy, Z_ROAD, zx + 1.2, zy + 0.55,
                           Z_ROAD + 0.012, "Mark_White")
                    zy += 1.15
        mb.build_object("ROAD_ST_%02d" % k, COLL["NYC_Streets"],
                        pivot=(CITY["cx"], sy, 0.0))


def generate_ground():
    """Island slab, seawall, river, mainland stubs."""
    mb = MB()
    x0, x1 = CITY["x0"] - 70, CITY["x1"] + 70
    y0, y1 = CITY["y0"] - 70, CITY["y1"] + 70
    mb.box(x0, y0, -9.0, x1, y1, 0.0, "Dirt_Earth")
    # seawall around the coast
    t = 3.0
    mb.box(x0, y0 - t, -1.5, x1, y0, 0.45, "Concrete_Dark")
    mb.box(x0, y1, -1.5, x1, y1 + t, 0.45, "Concrete_Dark")
    mb.box(x0 - t, y0, -1.5, x0, y1, 0.45, "Concrete_Dark")
    mb.box(x1, y0, -1.5, x1 + t, y1, 0.45, "Concrete_Dark")
    mb.build_object("ENV_Island_Ground", COLL["NYC_Ground"],
                    pivot=(CITY["cx"], CITY["cy"], 0.0))
    # rivers
    wmb = MB()
    wmb.box(CITY["cx"] - 8000, CITY["cy"] - 8000, WATER_Z,
            CITY["cx"] + 8000, CITY["cy"] + 8000, WATER_Z + 0.05, "Water_River")
    wmb.build_object("ENV_Water_Rivers", COLL["NYC_Ground"],
                     pivot=(CITY["cx"], CITY["cy"], 0.0))


# ==============================================================================
#  9. PARK
# ==============================================================================

def generate_park(preset, scale):
    blocks = CITY["park_blocks"]
    if not blocks:
        return
    rng = random.Random(ARGS["seed"] * 31)
    trees = 0
    tree_budget = int(preset["trees"] * scale * 0.45)
    tree_target = max(8, tree_budget // max(1, len(blocks)))
    first = True
    for (i, j) in sorted(blocks):
        x0, y0, x1, y1 = block_rect(i, j)
        mb = MB()
        # grass slab
        mb.box(x0, y0, 0.0, x1, y1, Z_LOT, "Grass_Park")
        # perimeter path + wall
        mb.box(x0, y0, Z_LOT, x1, y0 + 3.0, Z_LOT + 0.06, "Concrete_Light")
        mb.box(x0, y1 - 3.0, Z_LOT, x1, y1, Z_LOT + 0.06, "Concrete_Light")
        mb.box(x0, y0, Z_LOT, x0 + 3.0, y1, Z_LOT + 0.06, "Concrete_Light")
        mb.box(x1 - 3.0, y0, Z_LOT, x1, y1, Z_LOT + 0.06, "Concrete_Light")
        mb.ring_box(x0, y0, x1, y1, Z_LOT, Z_LOT + 0.9, 0.5, "Stone_Limestone")
        # interior paths (cross)
        mb.box((x0 + x1) / 2 - 1.8, y0 + 3, Z_LOT, (x0 + x1) / 2 + 1.8,
               y1 - 3, Z_LOT + 0.06, "Concrete_Light")
        mb.box(x0 + 3, (y0 + y1) / 2 - 1.8, Z_LOT, x1 - 3,
               (y0 + y1) / 2 + 1.8, Z_LOT + 0.06, "Concrete_Light")
        if first and (x1 - x0) > 60:
            # reservoir
            rx0, ry0 = x0 + 14, y0 + 14
            rx1, ry1 = x1 - 14, y1 - 60
            if rx1 - rx0 > 30 and ry1 - ry0 > 30:
                mb.box(rx0, ry0, Z_LOT, rx1, ry1, Z_LOT + 0.02, "Water_River")
                mb.ring_box(rx0, ry0, rx1, ry1, Z_LOT, Z_LOT + 0.8, 0.8,
                            "Stone_Limestone")
        mb.build_object("PARK_Block_R%dC%d" % (j, i), COLL["NYC_Park"],
                        pivot=((x0 + x1) / 2, (y0 + y1) / 2, 0.0))
        first = False
        # trees
        n = 0
        tries = 0
        while n < tree_target and tries < tree_target * 4:
            tries += 1
            tx = rng.uniform(x0 + 5, x1 - 5)
            ty = rng.uniform(y0 + 5, y1 - 5)
            # avoid paths
            if abs(tx - (x0 + x1) / 2) < 3.5 or abs(ty - (y0 + y1) / 2) < 3.5:
                continue
            if tx < x0 + 7 or tx > x1 - 7 or ty < y0 + 7 or ty > y1 - 7:
                continue
            place_tree(tx, ty, rng)
            n += 1
            trees += 1
    log("park trees: %d" % trees)


# ==============================================================================
#  10. STREET FURNITURE, VEGETATION, VEHICLES (linked-mesh instances)
# ==============================================================================

def build_prop_meshes():
    # ---- street lamp ----
    mb = MB()
    mb.cyl(0, 0, 0.0, 0.25, 0.24, None, 8, "Metal_DarkPaint")           # base
    mb.cyl(0, 0, 0.25, 8.0, 0.11, 0.07, 8, "Metal_DarkPaint")           # pole
    m = Matrix.Translation((0, 0.9, 7.85)) @ Matrix.Rotation(radians(18), 4, 'X')
    mb.box(-0.06, 0, -0.05, 0.06, 1.7, 0.05, "Metal_DarkPaint", matrix=m)
    mb.box(-0.16, 0, 7.2, 0.16, 1.3, 7.45, "Metal_DarkPaint")           # arm
    mb.box(-0.22, 1.15, 7.1, 0.22, 1.75, 7.32, "Metal_DarkPaint")       # head
    mb.box(-0.16, 1.2, 7.13, 0.16, 1.7, 7.28, "Lamp_Warm")              # lens
    PROP_MESHES["lamp"] = mb.build_mesh("PROP_LampPost")
    # ---- traffic light ----
    mb = MB()
    mb.cyl(0, 0, 0, 4.6, 0.14, 0.11, 8, "Metal_DarkPaint")
    mb.box(-0.08, 0, 4.3, 0.08, 3.6, 4.42, "Metal_DarkPaint")           # arm
    mb.box(-0.16, 3.4, 3.6, 0.16, 3.95, 4.55, "Metal_DarkPaint")        # head
    mb.box(-0.13, 3.55, 4.2, 0.13, 3.8, 4.45, "Signal_Red")
    mb.box(-0.13, 3.55, 3.98, 0.13, 3.8, 4.2, "Signal_Amber")
    mb.box(-0.13, 3.55, 3.76, 0.13, 3.8, 3.98, "Signal_Green")
    PROP_MESHES["tlight"] = mb.build_mesh("PROP_TrafficLight")
    # ---- fire hydrant ----
    mb = MB()
    mb.cyl(0, 0, 0, 0.7, 0.17, 0.15, 8, "Signal_Red")
    mb.sphere(0, 0, 0.72, 0.17, 0.17, 0.14, 8, 4, "Signal_Red")
    mb.cyl(0, 0, 0.3, 0.5, 0.06, 0.06, 6, "Signal_Red", axis='X')
    PROP_MESHES["hydrant"] = mb.build_mesh("PROP_Hydrant")
    # ---- tree ----
    mb = MB()
    mb.cyl(0, 0, 0, 3.2, 0.24, 0.14, 7, "Tree_Bark")
    mb.sphere(0.4, 0.3, 4.6, 2.6, 2.4, 2.2, 8, 5, "Tree_Foliage")
    mb.sphere(-1.4, -0.8, 4.0, 1.9, 1.8, 1.7, 8, 5, "Tree_Foliage")
    mb.sphere(1.1, -1.2, 3.6, 1.6, 1.5, 1.4, 8, 5, "Tree_Foliage")
    PROP_MESHES["tree"] = mb.build_mesh("VEG_Tree")
    # ---- cars (5 paint variants, taxi yellow too) ----
    paints = ["Car_Red", "Car_Blue", "Car_White", "Car_Black", "Car_Silver"]
    for pi, paint in enumerate(paints):
        mb = MB()
        mb.box(-0.9, -2.15, 0.32, 0.9, 2.15, 1.05, paint)               # body
        mb.box(-0.82, -0.75, 1.0, 0.82, 0.85, 1.55, "Glass_Car")        # cabin
        mb.box(-0.75, -1.35, 1.02, 0.75, -1.1, 1.5, paint)
        mb.box(-0.75, 1.1, 1.02, 0.75, 1.35, 1.5, paint)
        for (wx, wy) in ((-0.82, -1.45), (0.82, -1.45), (-0.82, 1.45), (0.82, 1.45)):
            mb.cyl(wx, wy, 0.0, 0.62, 0.31, None, 8, "Tire_Rubber", axis='X')
        PROP_MESHES["car%d" % pi] = mb.build_mesh("VEH_Car_%s" % paint)
    PROP_MESHES["taxi"] = PROP_MESHES.get("car0")
    log("prop meshes ready")


def place_tree(x, y, rng):
    ob = bpy.data.objects.new("VEG_Tree_%06d" % int(rng.random() * 1e6),
                              PROP_MESHES["tree"])
    ob.location = (x, y, Z_SWALK - 0.06)
    s = 0.75 + rng.random() * 0.6
    ob.rotation_euler = (0, 0, rng.uniform(0, 6.28))
    ob.scale = (s, s, s * rng.uniform(0.9, 1.25))
    COLL["NYC_Vegetation"].objects.link(ob)
    return ob


def place_car(x, y, angle, rng, parked=False):
    key = "car%d" % rng.randrange(5)
    ob = bpy.data.objects.new("VEH_Car_%06d" % int(rng.random() * 1e6),
                              PROP_MESHES[key])
    ob.location = (x, y, Z_ROAD - 0.02)
    ob.rotation_euler = (0, 0, angle + rng.uniform(-0.05, 0.05))
    COLL["NYC_Vehicles"].objects.link(ob)
    return ob


def scatter_props(preset, scale):
    rng = random.Random(ARGS["seed"] * 5077)
    bx, by = CITY["bx"], CITY["by"]
    x0c, x1c, y0c, y1c = CITY["x0"], CITY["x1"], CITY["y0"], CITY["y1"]
    # lamps along avenues (alternating sides)
    n_lamps = int(preset["lamps"] * scale)
    lamp_positions = []
    for k in range(bx + 1):
        ax = av_x(k)
        yy = y0c
        side = 1.0
        while yy < y1c:
            lamp_positions.append((ax + side * (AV_W / 2 - 0.8), yy, side * 90.0))
            yy += 46.0
            side = -side
    rng.shuffle(lamp_positions)
    for (lx, ly, ang) in lamp_positions[:n_lamps]:
        ob = bpy.data.objects.new("PROP_Lamp_%06d" % int(rng.random() * 1e6),
                                  PROP_MESHES["lamp"])
        ob.location = (lx, ly, Z_SWALK)
        ob.rotation_euler = (0, 0, radians(ang))
        COLL["NYC_StreetProps"].objects.link(ob)
    # traffic lights at intersections
    n_tl = int(preset["tl"] * scale)
    tl_positions = []
    for ak in range(bx + 1):
        for sj in range(by + 1):
            ax, sy = av_x(ak), st_y(sj)
            tl_positions.append((ax - AV_W / 2 - 1.2, sy - ST_W / 2 - 1.2, 180.0))
    rng.shuffle(tl_positions)
    for (tx, ty, ang) in tl_positions[:n_tl]:
        ob = bpy.data.objects.new("PROP_TLight_%06d" % int(rng.random() * 1e6),
                                  PROP_MESHES["tlight"])
        ob.location = (tx, ty, Z_SWALK)
        ob.rotation_euler = (0, 0, radians(ang))
        COLL["NYC_StreetProps"].objects.link(ob)
    # hydrants
    n_hyd = int(preset["hyd"] * scale)
    hyd_positions = []
    for k in range(bx + 1):
        ax = av_x(k)
        yy = y0c + 20
        while yy < y1c - 20:
            hyd_positions.append((ax + AV_W / 2 - 1.0, yy))
            yy += 130.0
    rng.shuffle(hyd_positions)
    for (hx, hy) in hyd_positions[:n_hyd]:
        ob = bpy.data.objects.new("PROP_Hydrant_%06d" % int(rng.random() * 1e6),
                                  PROP_MESHES["hydrant"])
        ob.location = (hx, hy, Z_SWALK)
        COLL["NYC_StreetProps"].objects.link(ob)
    # street trees along avenues in midtown/uptown + cars
    n_trees = int(preset["trees"] * scale * 0.55)
    tree_positions = []
    for k in range(bx + 1):
        ax = av_x(k)
        yy = y0c + 60
        while yy < y1c - 60:
            tree_positions.append((ax + AV_W / 2 - 2.2, yy))
            yy += 15.0
    rng.shuffle(tree_positions)
    for (tx, ty) in tree_positions[:n_trees]:
        place_tree(tx, ty, rng)
    # cars: parked rows on streets + traffic on avenues
    n_cars = int(preset["cars"] * scale)
    car_positions = []
    for sj in range(by + 1):
        sy = st_y(sj)
        direction = 90.0 if sj % 2 == 0 else -90.0
        xx = x0c + 30
        while xx < x1c - 30:
            if rng.random() < 0.42:
                car_positions.append((xx, sy - ST_W / 2 + 1.6, direction))
                if rng.random() < 0.5:
                    car_positions.append((xx + 6.0, sy + ST_W / 2 - 1.6,
                                          direction + 180.0))
            xx += 9.5
    for ak in range(bx + 1):
        ax = av_x(ak)
        direction = 0.0 if ak % 2 == 0 else 180.0
        yy = y0c + 50
        while yy < y1c - 50:
            if rng.random() < 0.30:
                car_positions.append((ax - AV_W * 0.24, yy, direction))
                if rng.random() < 0.35:
                    car_positions.append((ax + AV_W * 0.24, yy + 7.0, direction))
            yy += 11.0
    rng.shuffle(car_positions)
    for (cx_, cy_, ang) in car_positions[:n_cars]:
        place_car(cx_, cy_, ang, rng)
    log("props placed: lamps~%d tlights~%d hydrants~%d streettrees~%d cars~%d"
        % (min(n_lamps, len(lamp_positions)), min(n_tl, len(tl_positions)),
           min(n_hyd, len(hyd_positions)), min(n_trees, len(tree_positions)),
           min(n_cars, len(car_positions))))


# ==============================================================================
#  11. BRIDGES + ELEVATED RAIL VIADUCT
# ==============================================================================

def _deck_with_markings(mb, x0, y0, x1, y1, z, width, axis, mat="Asphalt_Road"):
    mb.box(x0, y0, z, x1, y1, z + 0.12, mat)
    # centre line
    if axis == 'X':
        mb.box(x0, (y0 + y1) / 2 - 0.1, z + 0.12, x1, (y0 + y1) / 2 + 0.1,
               z + 0.135, "Mark_Yellow")
    else:
        mb.box((x0 + x1) / 2 - 0.1, y0, z + 0.12, (x0 + x1) / 2 + 0.1, y1,
               z + 0.135, "Mark_Yellow")
    # railings
    t = 0.25
    if axis == 'X':
        mb.box(x0, y0 - t, z + 0.12, x1, y0, z + 1.35, "Metal_SteelTruss")
        mb.box(x0, y1, z + 0.12, x1, y1 + t, z + 1.35, "Metal_SteelTruss")
    else:
        mb.box(x0 - t, y0, z + 0.12, x0, y1, z + 1.35, "Metal_SteelTruss")
        mb.box(x1, y0, z + 0.12, x1 + t, y1, z + 1.35, "Metal_SteelTruss")


def generate_suspension_bridge():
    """West suspension bridge along an avenue line."""
    if not ARGS["bridges"]:
        return
    rng = random.Random(ARGS["seed"] * 977)
    # bridge runs E-W, aligned with a cross street for a clean landing
    y_line = st_y(2)
    x_isl = CITY["x0"] - 70.0            # island west coast
    x_stub = x_isl - 660.0               # mainland stub (far end)
    deck_w = 18.0
    deck_z = 15.0
    steel = MB()
    road = MB()
    conc = MB()
    # ramp on the island (sloping from 0 to deck_z)
    ramp_len = 210.0
    nseg = 7
    for s in range(nseg):
        z_a = deck_z * s / nseg
        z_b = deck_z * (s + 1) / nseg
        xa = x_isl + ramp_len * (1 - s / nseg)
        xb = x_isl + ramp_len * (1 - (s + 1) / nseg)
        ang = math.atan2(z_b - z_a, (xa - xb))
        ln = sqrt((xa - xb) ** 2 + (z_b - z_a) ** 2) + 1.0
        m = (Matrix.Translation(((xa + xb) / 2, y_line, (z_a + z_b) / 2)) @
             Matrix.Rotation(ang, 4, 'Y'))
        m = m @ Matrix.Diagonal((ln, deck_w, 1.0, 1.0))
        steel.box(-0.5, -0.5, -0.8, 0.5, 0.5, 0.0, "Metal_SteelTruss", matrix=m)
    # columns under ramp
    xx = x_isl + 20
    while xx < x_isl + ramp_len:
        zc = deck_z * (1 - (xx - x_isl) / ramp_len)
        if zc > 3.0:
            conc.box(xx - 1.1, y_line - deck_w / 2 - 1, 0.0, xx + 1.1,
                     y_line + deck_w / 2 + 1, zc, "Concrete_Dark")
        xx += 30.0
    # main deck over water
    _deck_with_markings(road, x_stub, y_line - deck_w / 2, x_isl, y_line + deck_w / 2,
                        deck_z, deck_w, 'X')
    # stiffening truss below deck
    tx = x_stub
    while tx < x_isl - 10:
        for yy in (y_line - deck_w / 2, y_line + deck_w / 2):
            steel.box(tx, yy - 0.35, deck_z - 2.6, tx + 10.0, yy + 0.35,
                      deck_z, "Metal_SteelTruss")
            # diagonals
            steel.box(tx + 0.2, yy - 0.15, deck_z - 2.4, tx + 4.8, yy + 0.15,
                      deck_z - 0.2, "Metal_SteelTruss")
            steel.box(tx + 5.2, yy - 0.15, deck_z - 0.2, tx + 9.8, yy + 0.15,
                      deck_z - 2.4, "Metal_SteelTruss")
        tx += 10.0
    # towers
    tower_xs = (x_isl - 240.0, x_isl - 430.0)
    tower_top = 62.0
    for txx in tower_xs:
        for yy in (y_line - deck_w / 2 - 1.5, y_line + deck_w / 2 + 1.5):
            conc.box(txx - 3.2, yy - 3.2, -2.0, txx + 3.2, yy + 3.2,
                     tower_top, "Concrete_Tower")
        for zb in (12.0, 34.0, 54.0):
            steel.box(txx - 3.4, y_line - deck_w / 2 - 1.5, zb, txx + 3.4,
                      y_line + deck_w / 2 + 1.5, zb + 3.2, "Metal_SteelTruss")
        # tower saddle
        steel.box(txx - 1.2, y_line - deck_w / 2 - 1.8, tower_top, txx + 1.2,
                  y_line - deck_w / 2 - 1.2, tower_top + 2.0, "Metal_SteelTruss")
        steel.box(txx - 1.2, y_line + deck_w / 2 + 1.2, tower_top, txx + 1.2,
                  y_line + deck_w / 2 + 1.8, tower_top + 2.0, "Metal_SteelTruss")
    # main cables (2) + hangers
    tA, tB = tower_xs
    mid_dip = deck_z + 8.0
    for yy in (y_line - deck_w / 2 - 1.5, y_line + deck_w / 2 + 1.5):
        pts = []
        # anchor (island end) -> tower A
        for i in range(13):
            u = i / 12.0
            xx_ = x_isl - 20.0 + (tA - (x_isl - 20.0)) * u
            zz_ = deck_z + 1.5 + (tower_top + 2.0 - (deck_z + 1.5)) * (u ** 1.5)
            pts.append((xx_, yy, zz_))
        # tower A -> mid -> tower B (catenary)
        for i in range(1, 33):
            u = i / 32.0
            xx_ = tA + (tB - tA) * u
            par = 1.0 - (2.0 * u - 1.0) ** 2
            zz_ = tower_top + 2.0 - par * (tower_top + 2.0 - mid_dip)
            pts.append((xx_, yy, zz_))
        # tower B -> anchor (stub end)
        for i in range(1, 14):
            u = i / 13.0
            xx_ = tB + (x_stub + 30.0 - tB) * u
            zz_ = tower_top + 2.0 - (tower_top + 2.0 - (deck_z + 1.5)) * (u ** 1.5)
            pts.append((xx_, yy, zz_))
        steel.tube(pts, 0.42, 6, "Metal_SteelTruss")
        # hangers between towers
        xx = tA + 12.0
        while xx < tB - 10.0:
            u = (xx - tA) / (tB - tA)
            par = 1.0 - (2.0 * u - 1.0) ** 2
            zc = tower_top + 2.0 - par * (tower_top + 2.0 - mid_dip)
            if zc - (deck_z + 1.4) > 2.0:
                steel.box(xx - 0.07, yy - 0.07, deck_z + 1.4, xx + 0.07,
                          yy + 0.07, zc, "Metal_SteelTruss")
            xx += 12.0
    # anchor blocks + mainland stub + stub road
    for (axx) in (x_isl - 14.0, x_stub + 30.0):
        conc.box(axx - 8, y_line - deck_w / 2 - 3, 0.5, axx + 8,
                 y_line + deck_w / 2 + 3, deck_z + 2.2, "Concrete_Dark")
    conc.box(x_stub - 90, y_line - 60, -6.0, x_stub + 40, y_line + 60,
             0.6, "Dirt_Earth")
    road.box(x_stub - 90, y_line - deck_w / 2, 0.6, x_stub + 10,
             y_line + deck_w / 2, 0.72, "Asphalt_Road")
    # deck lamps + cars
    xx = x_isl - 40
    while xx > x_stub + 30:
        ob = bpy.data.objects.new("PROP_Lamp_Bridge_%d" % int(xx),
                                  PROP_MESHES["lamp"])
        ob.location = (xx, y_line + deck_w / 2 + 1.2, deck_z + 0.12)
        ob.rotation_euler = (0, 0, radians(-90))
        COLL["NYC_Bridges"].objects.link(ob)
        xx -= 45.0
    for i in range(6):
        place_car(x_isl - 60 - i * 14.0,
                  y_line + (deck_w * 0.22 if i % 2 else -deck_w * 0.22),
                  90.0 * (1 if i % 2 else -1), rng)
    steel.build_object("BRG_Suspension_Steel", COLL["NYC_Bridges"])
    road.build_object("BRG_Suspension_Road", COLL["NYC_Bridges"])
    conc.build_object("BRG_Suspension_Concrete", COLL["NYC_Bridges"])


def generate_truss_bridge():
    """North Warren-truss bridge along an avenue line."""
    if not ARGS["bridges"]:
        return
    rng = random.Random(ARGS["seed"] * 1543)
    x_line = av_x(min(3, CITY["bx"]))
    y_isl = CITY["y1"] + 70.0
    y_stub = y_isl + 540.0
    deck_w = 18.0
    deck_z = 12.0
    steel = MB()
    road = MB()
    conc = MB()
    # ramp on island
    ramp_len = 180.0
    nseg = 6
    for s in range(nseg):
        z_a = deck_z * s / nseg
        z_b = deck_z * (s + 1) / nseg
        ya = y_isl - ramp_len * (1 - s / nseg)
        yb = y_isl - ramp_len * (1 - (s + 1) / nseg)
        ang = math.atan2(z_b - z_a, (yb - ya))
        ln = sqrt((ya - yb) ** 2 + (z_b - z_a) ** 2) + 1.0
        m = (Matrix.Translation((x_line, (ya + yb) / 2, (z_a + z_b) / 2)) @
             Matrix.Rotation(ang, 4, 'X'))
        m = m @ Matrix.Diagonal((deck_w, ln, 1.0, 1.0))
        steel.box(-0.5, -0.5, -0.8, 0.5, 0.5, 0.0, "Metal_SteelTruss", matrix=m)
    # columns under ramp
    yy = y_isl - 25
    while yy > y_isl - ramp_len:
        zc = deck_z * (1 - (y_isl - yy) / ramp_len)
        if zc > 3.0:
            conc.box(x_line - deck_w / 2 - 1, yy - 1.1, 0.0, x_line + deck_w / 2 + 1,
                     yy + 1.1, zc, "Concrete_Dark")
        yy -= 30.0
    # main deck over water
    _deck_with_markings(road, x_line - deck_w / 2, y_isl, x_line + deck_w / 2,
                        y_stub, deck_z, deck_w, 'Y')
    # Warren truss sides + bottom
    ty = y_isl
    while ty < y_stub - 10:
        for xx in (x_line - deck_w / 2, x_line + deck_w / 2):
            steel.box(xx - 0.3, ty, deck_z - 2.4, xx + 0.3, ty + 10.0,
                      deck_z - 0.1, "Metal_SteelTruss")
            steel.box(xx - 0.14, ty + 0.2, deck_z - 2.2, xx + 0.14, ty + 4.8,
                      deck_z - 0.3, "Metal_SteelTruss")
            steel.box(xx - 0.14, ty + 5.2, deck_z - 0.3, xx + 0.14, ty + 9.8,
                      deck_z - 2.2, "Metal_SteelTruss")
            steel.box(xx - 0.14, ty + 2.5, deck_z - 2.9, xx + 0.14, ty + 7.5,
                      deck_z - 2.75, "Metal_SteelTruss")
        ty += 10.0
    # piers in the water
    py = y_isl + 90
    while py < y_stub - 40:
        for xx in (x_line - deck_w / 2 + 2, x_line + deck_w / 2 - 2):
            conc.box(xx - 1.6, py - 1.6, WATER_Z - 2, xx + 1.6, py + 1.6,
                     deck_z - 2.4, "Concrete_Dark")
        conc.box(x_line - deck_w / 2, py - 1.8, deck_z - 2.6,
                 x_line + deck_w / 2, py + 1.8, deck_z - 2.2, "Concrete_Tower")
        py += 85.0
    # abutments + stub
    conc.box(x_line - 40, y_stub - 6, 0.5, x_line + 40, y_stub + 60, deck_z + 1.5,
             "Concrete_Dark")
    conc.box(x_line - 50, y_stub, -6.0, x_line + 50, y_stub + 150, 0.6, "Dirt_Earth")
    road.box(x_line - deck_w / 2, y_stub + 10, 0.6, x_line + deck_w / 2,
             y_stub + 150, 0.72, "Asphalt_Road")
    # deck cars
    for i in range(5):
        place_car(x_line + (deck_w * 0.22 if i % 2 else -deck_w * 0.22),
                  y_isl + 40 + i * 15.0, 0.0 if i % 2 else 180.0, rng)
    steel.build_object("BRG_Truss_Steel", COLL["NYC_Bridges"])
    road.build_object("BRG_Truss_Road", COLL["NYC_Bridges"])
    conc.build_object("BRG_Truss_Concrete", COLL["NYC_Bridges"])


def generate_viaduct():
    """Elevated rail viaduct running along the park's east side."""
    if not ARGS["bridges"]:
        return
    park = sorted(CITY["park_blocks"])
    if not park:
        return
    i_east = max(i for (i, j) in park) + 1
    x_line = av_x(i_east) if i_east <= CITY["bx"] else MARGIN + AV_W / 2
    js = sorted(set(j for (i, j) in park))
    y_start = st_y(min(js)) - 120.0
    y_end = st_y(max(js)) + 120.0
    deck_z = 10.5
    steel = MB()
    conc = MB()
    # columns
    yy = y_start
    while yy < y_end:
        conc.box(x_line - 1.3, yy - 1.3, 0.0, x_line + 1.3, yy + 1.3,
                 deck_z - 1.2, "Concrete_Tower")
        conc.box(x_line - 2.6, yy - 2.6, 0.0, x_line + 2.6, yy + 2.6, 0.6,
                 "Concrete_Dark")
        yy += 24.0
    # deck
    steel.box(x_line - 4.5, y_start, deck_z - 1.2, x_line + 4.5, y_end,
              deck_z, "Metal_SteelTruss")
    steel.box(x_line - 4.9, y_start, deck_z, x_line - 4.5, y_end, deck_z + 1.1,
              "Metal_SteelTruss")
    steel.box(x_line + 4.5, y_start, deck_z, x_line + 4.9, y_end, deck_z + 1.1,
              "Metal_SteelTruss")
    # cross beams
    yy = y_start
    while yy < y_end:
        steel.box(x_line - 4.5, yy - 0.25, deck_z - 1.15, x_line + 4.5,
                  yy + 0.25, deck_z - 0.9, "Metal_SteelTruss")
        yy += 6.0
    # ties + rails
    yy = y_start
    while yy < y_end:
        steel.box(x_line - 3.4, yy, deck_z, x_line + 3.4, yy + 0.3, deck_z + 0.18,
                  "Wood_Tank")
        yy += 2.4
    steel.box(x_line - 2.0 - 0.06, y_start, deck_z + 0.18, x_line - 2.0 + 0.06,
              y_end, deck_z + 0.42, "Rail_Steel")
    steel.box(x_line + 2.0 - 0.06, y_start, deck_z + 0.18, x_line + 2.0 + 0.06,
              y_end, deck_z + 0.42, "Rail_Steel")
    # two simple stations
    for (sy, name) in ((st_y(min(js)) - 40, "A"), (st_y(max(js)) + 40, "B")):
        conc.box(x_line - 5.6, sy - 12, deck_z, x_line + 5.6, sy + 12,
                 deck_z + 0.25, "Concrete_Light")
        steel.box(x_line - 5.6, sy - 12, deck_z + 3.4, x_line + 5.6, sy - 11.6,
                  deck_z + 3.6, "Metal_SteelTruss")
        steel.box(x_line - 5.6, sy + 11.6, deck_z + 3.4, x_line + 5.6, sy + 12,
                  deck_z + 3.6, "Metal_SteelTruss")
        for k in range(5):
            py = sy - 9 + k * 4.5
            steel.box(x_line - 5.4, py - 0.12, deck_z + 0.25, x_line + 5.4,
                      py + 0.12, deck_z + 3.5, "Metal_SteelTruss")
        steel.box(x_line - 5.7, sy - 12, deck_z + 3.5, x_line + 5.7, sy + 12,
                  deck_z + 3.8, "Metal_Galvanized")
    steel.build_object("ELV_RailViaduct_Steel", COLL["NYC_Bridges"])
    conc.build_object("ELV_RailViaduct_Concrete", COLL["NYC_Bridges"])


# ==============================================================================
#  12. SCENE / VIEWPORT / CAMERA / LIGHT / COLLECTIONS
# ==============================================================================

COLLECTION_NAMES = [
    "NYC_Ground", "NYC_Streets", "NYC_Downtown", "NYC_Civic", "NYC_Midtown",
    "NYC_Parkside", "NYC_Uptown", "NYC_Landmarks", "NYC_Facade_Instances",
    "NYC_Park", "NYC_Vegetation", "NYC_StreetProps", "NYC_Vehicles",
    "NYC_Bridges",
]


def setup_collections():
    scene = bpy.context.scene
    for name in COLLECTION_NAMES:
        old = bpy.data.collections.get(name)
        if old is not None:
            COLL[name] = old
            continue
        col = bpy.data.collections.new(name)
        scene.collection.children.link(col)
        COLL[name] = col


def clear_scene_defaults():
    """Remove factory cube/camera/light and orphans."""
    for ob in list(bpy.data.objects):
        if ob.users_scene:
            try:
                bpy.data.objects.remove(ob, do_unlink=True)
            except Exception:
                pass
    if hasattr(bpy.data, "orphans_purge"):
        for _ in range(3):
            try:
                bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True,
                                       do_recursive=True)
            except Exception:
                break


def clear_city():
    """Remove all NYC_* collections/objects (used by the rebuild operator)."""
    scene = bpy.context.scene
    for name in list(bpy.data.collections.keys()):
        if name.startswith("NYC_"):
            col = bpy.data.collections[name]
            for ob in list(col.objects):
                bpy.data.objects.remove(ob, do_unlink=True)
            for ch in list(col.children):
                for ob in list(ch.objects):
                    bpy.data.objects.remove(ob, do_unlink=True)
                bpy.data.collections.remove(ch, do_unlink=True)
            try:
                bpy.data.collections.remove(col, do_unlink=True)
            except Exception:
                pass
    # any stray root-level NYC objects
    for ob in list(scene.collection.objects):
        if ob.name.startswith(("BLD_", "WI_", "PROP_", "VEG_", "VEH_", "BRG_",
                               "ELV_", "PARK_", "LMK_", "ROAD_", "SIDEWALK_",
                               "PLAZA_", "PARKINGLOT_", "ENV_", "CAM_", "SUN_")):
            bpy.data.objects.remove(ob, do_unlink=True)
    if hasattr(bpy.data, "orphans_purge"):
        for _ in range(4):
            try:
                bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True,
                                       do_recursive=True)
            except Exception:
                break
    COLL.clear()


def setup_scene_viewport(preset_name):
    """World, sun, camera, EEVEE settings, viewport shading."""
    scene = bpy.context.scene
    # render engine: EEVEE (3.6 legacy / 4.x Next)
    try:
        scene.render.engine = 'BLENDER_EEVEE'
    except TypeError:
        try:
            scene.render.engine = 'BLENDER_EEVEE_NEXT'
        except Exception:
            pass
    # EEVEE quality toggles (guarded — legacy EEVEE only)
    try:
        ee = scene.eevee
        for attr, val in (("use_ssr", True), ("use_ssr_refraction", True),
                          ("use_gtao", True), ("use_bloom", False),
                          ("use_soft_shadows", False)):
            if hasattr(ee, attr):
                setattr(ee, attr, val)
    except Exception:
        pass
    # world
    world = scene.world
    if world is None:
        world = bpy.data.worlds.new("NYC_World")
        scene.world = world
    if world.use_nodes:
        bg = None
        for n in world.node_tree.nodes:
            if n.type == 'BACKGROUND':
                bg = n
                break
        if bg is not None:
            bg.inputs[0].default_value = (0.32, 0.42, 0.62, 1.0)
            if "Strength" in bg.inputs:
                bg.inputs["Strength"].default_value = 1.0
    else:
        world.color = (0.32, 0.42, 0.62)
    # sun (for solid mode / scene lights preview)
    if "SUN_NYC_Key" not in bpy.data.objects:
        sun = bpy.data.objects.new("SUN_NYC_Key",
                                   bpy.data.lights.new("SUN_NYC_Key", 'SUN'))
        sun.data.energy = 4.0
        sun.data.angle = radians(2.0)
        sun.rotation_euler = (radians(55), 0, radians(35))
        scene.collection.objects.link(sun)
    # hero camera
    if "CAM_NYC_Hero" not in bpy.data.objects:
        cam_data = bpy.data.cameras.new("CAM_NYC_Hero")
        cam_data.lens = 32.0
        cam = bpy.data.objects.new("CAM_NYC_Hero", cam_data)
        size = CITY["size"]
        loc = Vector((CITY["cx"] + size * 0.38, CITY["cy"] - size * 0.62, 420.0))
        target = Vector((CITY["cx"], CITY["cy"] + size * 0.12, 70.0))
        cam.location = loc
        direction = (target - loc).normalized()
        cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(cam)
        scene.camera = cam
    # viewport shading (GUI only)
    if not bpy.app.background:
        try:
            for win in bpy.context.window_manager.windows:
                for area in win.screen.areas:
                    if area.type == 'VIEW_3D':
                        space = area.spaces.active
                        space.shading.type = 'MATERIAL'
                        space.clip_start = 1.0
                        space.clip_end = 14000.0
                        space.lens = 35.0
                        space.overlay.show_statistics = True
                        space.overlay.show_overlays = True
                        r3d = space.region_3d
                        r3d.view_perspective = 'PERSP'
                        r3d.view_location = (CITY["cx"], CITY["cy"], 90.0)
                        r3d.view_distance = CITY["size"] * 1.05
                        r3d.view_rotation = Euler((radians(68), 0.0,
                                                   radians(132)), 'XYZ').to_quaternion()
        except Exception:
            print("[NYC] viewport setup skipped (no 3D view found)")


# ==============================================================================
#  13. STATISTICS / REPORT / SAVE
# ==============================================================================

def collect_stats():
    objs = list(bpy.data.objects)
    mesh_objs = [o for o in objs if o.type == 'MESH']
    verts = 0
    polys = 0
    for me in bpy.data.meshes:
        if me.users:
            verts += len(me.vertices)
            polys += len(me.polygons)
    # effective polygons: source + instanced frames (real per-bucket counts)
    inst_quads = 0
    for key, fme in FRAME_MESHES.items():
        inst_quads += len(fme.polygons) * STATS.get("frames_%s" % key, 0)
    eff = polys + inst_quads
    return dict(objects=len(objs), mesh_objects=len(mesh_objs),
                verts=verts, polys=polys, effective_polys=eff,
                buildings=STATS["buildings"], windows=STATS["windows"],
                carriers=STATS["carriers"], materials=len(MATLIB),
                collections=len([c for c in bpy.data.collections
                                 if c.name.startswith("NYC_")]),
                landmarks=STATS["landmark"])


def print_report(preset_name, scale, stats, gen_time):
    L = []
    bar = "=" * 78
    L.append(bar)
    L.append("  NYC VIEWPORT EXTREME  —  GENERATION REPORT")
    L.append(bar)
    L.append("  Blender version .......... %s" % bpy.app.version_string)
    L.append("  Complexity preset ........ %s%s" %
             (preset_name, " (x%.2f scale)" % scale if scale != 1.0 else ""))
    L.append("  City grid ................ %d x %d blocks  (~%.1f km x %.1f km)"
             % (CITY["bx"], CITY["by"],
                (CITY["x1"] - CITY["x0"]) / 1000.0,
                (CITY["y1"] - CITY["y0"]) / 1000.0))
    L.append("  Buildings ................ %d  (landmarks: %d)"
             % (stats["buildings"], stats["landmarks"]))
    L.append("  Archetypes ............... %s" %
             ", ".join("%s=%d" % kv for kv in sorted(STATS["archetypes"].items())))
    L.append("  Districts ................ %s" %
             ", ".join("%s=%d" % kv for kv in sorted(STATS["districts"].items())))
    L.append("  Window instances ......... %d  (face-instanced frames on glass carriers)"
             % stats["windows"])
    L.append("  Window carriers .......... %d" % stats["carriers"])
    L.append("  Special lots ............. plazas=%d parking=%d lots=%d"
             % (STATS["plazas"], STATS["parking"], STATS["lots"]))
    L.append(" -" * 78)
    L.append("  Total objects ............ %d" % stats["objects"])
    L.append("  Mesh objects ............. %d" % stats["mesh_objects"])
    L.append("  Total vertices ........... %d" % stats["verts"])
    L.append("  Total polygons (source) .. %d" % stats["polys"])
    L.append("  Effective polygons ....... ~%d (incl. instanced window frames)"
             % stats["effective_polys"])
    L.append("  Materials ................ %d" % stats["materials"])
    L.append("  Collections .............. %d" % stats["collections"])
    L.append("  Generation time .......... %.1f s" % gen_time)
    L.append(bar)
    L.append("  VIEWPORT: switch to Material Preview (Z -> 2 or the sphere icon).")
    L.append("  Open the 'NYC GPU Stress' panel in the 3D View sidebar (N key)")
    L.append("  for live stats, complexity toggles and the auto-orbit FPS test.")
    L.append(bar)
    txt = "\n".join(L)
    print(txt)
    return txt


def save_blend(preset_name, report_txt):
    if not ARGS["save"]:
        return None
    out = ARGS["out"]
    if out is None:
        try:
            out = os.path.dirname(os.path.abspath(__file__))
        except NameError:
            out = os.getcwd()
    try:
        if not os.path.isdir(out):
            os.makedirs(out, exist_ok=True)
    except Exception:
        out = os.getcwd()
    path = os.path.join(out, "NYC_ViewportExtreme_%s.blend" % preset_name)
    # embed this script into the .blend so the benchmark panel can be restored
    try:
        src = None
        try:
            with open(os.path.abspath(__file__), "r") as fh:
                src = fh.read()
        except Exception:
            sp = getattr(bpy.context, "space_data", None)
            if sp is not None and getattr(sp, "type", "") == 'TEXT_EDITOR':
                src = sp.text.as_string()
        if src:
            t = bpy.data.texts.get("NYC_ViewPort_Extreme") or \
                bpy.data.texts.new("NYC_ViewPort_Extreme")
            t.from_string(src)
    except Exception:
        pass
    t_save = time.perf_counter()
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=True)
    log("saved %s (%.1fs)" % (path, time.perf_counter() - t_save))
    try:
        with open(os.path.join(out, "NYC_ViewportExtreme_%s_report.txt"
                               % preset_name), "w") as fh:
            fh.write(report_txt)
    except Exception:
        pass
    return path


# ==============================================================================
#  14. UI — sidebar panel, rebuild, toggles, stats, FPS benchmark
# ==============================================================================

TOGGLE_MAP = {
    'WINDOWS': ("NYC_Facade_Instances", "Window instances"),
    'PROPS': ("NYC_StreetProps", "Street props"),
    'VEG': ("NYC_Vegetation", "Trees"),
    'VEHICLES': ("NYC_Vehicles", "Cars"),
    'BRIDGES': ("NYC_Bridges", "Bridges/viaduct"),
    'PARK': ("NYC_Park", "Park terrain"),
}


class NYC_OT_rebuild(bpy.types.Operator):
    """Clear the generated city and rebuild at the chosen complexity preset.
    Heavy operation — expect up to a few minutes at EXTREME/ULTRA."""
    bl_idname = "nyc.rebuild_city"
    bl_label = "Rebuild City"
    bl_options = {'REGISTER'}

    preset: bpy.props.EnumProperty(
        name="Preset",
        description="Complexity preset for the rebuild",
        items=[(k, k, "%s complexity" % k) for k in PRESET_ORDER],
        default='MEDIUM')

    def execute(self, context):
        t = time.perf_counter()
        clear_city()
        generate_city(self.preset, 1.0)
        dt = time.perf_counter() - t
        self.report({'INFO'}, "City rebuilt at %s in %.1fs — see console for the "
                              "full report" % (self.preset, dt))
        return {'FINISHED'}


class NYC_OT_toggle(bpy.types.Operator):
    """Instantly reduce viewport workload by hiding a detail collection."""
    bl_idname = "nyc.toggle_collection"
    bl_label = "Toggle Detail Layer"
    bl_options = {'REGISTER'}

    target: bpy.props.EnumProperty(
        name="Layer",
        items=[(k, v[1], "Show/hide %s" % v[1]) for k, v in TOGGLE_MAP.items()],
        default='WINDOWS')

    def execute(self, context):
        cname, label = TOGGLE_MAP[self.target]
        col = bpy.data.collections.get(cname)
        if col is None:
            self.report({'WARNING'}, "Collection %s not found" % cname)
            return {'CANCELLED'}
        col.hide_viewport = not col.hide_viewport
        col.hide_render = col.hide_viewport
        state = "HIDDEN (load removed)" if col.hide_viewport else "visible"
        self.report({'INFO'}, "%s: %s" % (label, state))
        return {'FINISHED'}


class NYC_OT_stats(bpy.types.Operator):
    """Recompute and print scene statistics to the console."""
    bl_idname = "nyc.print_stats"
    bl_label = "Print Scene Stats"
    bl_options = {'REGISTER'}

    def execute(self, context):
        st = collect_stats()
        rpt = print_report(context.scene.get("NYC_preset", "MEDIUM"),
                           context.scene.get("NYC_scale", 1.0), st, 0.0)
        self.report({'INFO'}, "Objects %d | polys %d | window instances %d — "
                              "full report in console" %
                    (st["objects"], st["polys"], st["windows"]))
        return {'FINISHED'}


class NYC_OT_benchmark(bpy.types.Operator):
    """Auto-orbits the 3D viewport for 20 s and measures real viewport FPS
    via a draw callback. Results go to the console and a popup."""
    bl_idname = "nyc.viewport_benchmark"
    bl_label = "Run Viewport FPS Test (20s)"
    bl_options = {'REGISTER'}

    _timer = None
    _times = None
    _handler = None
    _area = None
    _duration = 20.0

    def invoke(self, context, event):
        if context.area is None or context.area.type != 'VIEW_3D':
            self.report({'WARNING'}, "Run this from a 3D Viewport")
            return {'CANCELLED'}
        self._times = []
        self._area = context.area
        area = context.area
        region = context.region

        def _draw_cb(times):
            times.append(time.perf_counter())

        try:
            self._handler = bpy.types.SpaceView3D.draw_handler_add(
                _draw_cb, (self._times,), 'WINDOW', 'POST_PIXEL')
        except Exception:
            self.report({'WARNING'}, "Could not install draw callback")
            return {'CANCELLED'}
        self._timer = context.window_manager.event_timer_add(
            1 / 60, window=context.window)
        context.window_manager.modal_handler_add(self)
        self._t_start = time.perf_counter()
        self.report({'INFO'}, "Benchmarking — orbiting for %ds..." % self._duration)
        return {'RUNNING_MODAL'}

    def modal(self, context, event):
        if event.type == 'ESC':
            self._finish(context)
            return {'CANCELLED'}
        if event.type == 'TIMER':
            try:
                space = self._area.spaces.active
                r3d = space.region_3d
                r3d.view_rotation.rotate(Euler((0.0, 0.0, 0.012), 'XYZ'))
                self._area.tag_redraw()
            except Exception:
                self._finish(context)
                return {'CANCELLED'}
            if time.perf_counter() - self._t_start > self._duration:
                self._finish(context)
                return {'FINISHED'}
        return {'PASS_THROUGH'}

    def _finish(self, context):
        if self._timer is not None:
            context.window_manager.event_timer_remove(self._timer)
            self._timer = None
        if self._handler is not None:
            try:
                bpy.types.SpaceView3D.draw_handler_remove(self._handler, 'WINDOW')
            except Exception:
                pass
            self._handler = None
        t = self._times or []
        fps = []
        for a, b in zip(t[:-1], t[1:]):
            d = b - a
            if 0.0005 < d < 0.5:
                fps.append(1.0 / d)
        if fps:
            fps.sort()
            n = len(fps)
            msg = ("FPS over %d frames: avg %.1f | min %.1f | median %.1f | "
                   "max %.1f" % (n, sum(fps) / n, fps[0], fps[n // 2], fps[-1]))
            print("[NYC BENCHMARK] " + msg)
            self.report({'INFO'}, msg)
        else:
            self.report({'WARNING'}, "No frames measured")


class NYC_PT_panel(bpy.types.Panel):
    """NYC Viewport Extreme benchmark controls."""
    bl_label = "NYC GPU Stress"
    bl_space_type = 'VIEW_3D'
    bl_region_type = 'UI'
    bl_category = 'NYC GPU Stress'

    def draw(self, context):
        lay = self.layout
        scene = context.scene
        preset = scene.get("NYC_preset", "—")
        lay.label(text="Preset: %s" % preset, icon='MOD_BUILD')
        lay.prop(scene, "nyc_preset", text="")
        lay.operator("nyc.rebuild_city", text="Rebuild City At Preset",
                     icon='FILE_REFRESH')
        lay.separator()
        box = lay.box()
        box.label(text="Complexity levers (instant):")
        col = box.column(align=True)
        for key, (cname, label) in TOGGLE_MAP.items():
            c = bpy.data.collections.get(cname)
            icon = 'HIDE_OFF' if (c is None or not c.hide_viewport) else 'HIDE_ON'
            op = col.operator("nyc.toggle_collection", text=label, icon=icon)
            op.target = key
        lay.separator()
        box = lay.box()
        box.label(text="Scene statistics:")
        st = scene.get("NYC_REPORT", {})
        rows = [("Objects", st.get("objects", 0)),
                ("Mesh objects", st.get("mesh_objects", 0)),
                ("Vertices", st.get("verts", 0)),
                ("Polygons", st.get("polys", 0)),
                ("Window instances", st.get("windows", 0)),
                ("Buildings", st.get("buildings", 0)),
                ("Materials", st.get("materials", 0))]
        for k, v in rows:
            box.label(text="%s: %s" % (k, format(int(v), ",")))
        box.operator("nyc.print_stats", icon='INFO')
        lay.separator()
        lay.operator("nyc.viewport_benchmark", icon='MOD_TIME')


def register_ui():
    for cls in (NYC_OT_rebuild, NYC_OT_toggle, NYC_OT_stats,
                NYC_OT_benchmark, NYC_PT_panel):
        try:
            bpy.utils.register_class(cls)
        except Exception:
            pass                    # already registered in this session
    try:
        if not hasattr(bpy.types.Scene, "nyc_preset"):
            bpy.types.Scene.nyc_preset = bpy.props.EnumProperty(
                name="NYC preset",
                description="Target complexity for the next rebuild",
                items=[(k, k, "%s complexity" % k) for k in PRESET_ORDER],
                default='MEDIUM')
    except Exception as e:
        print("[NYC] UI registration issue: %s" % e)


# ==============================================================================
#  15. MAIN GENERATION PIPELINE
# ==============================================================================

def generate_city(preset_name=DEFAULT_PRESET, scale=None):
    """Generate (or regenerate) the whole city. Called by main() and the
    rebuild operator."""
    global RNG, STATS, _T0
    preset = PRESETS[preset_name]
    if scale is None:
        scale = ARGS["scale"]
    # clear cached datablock references (a previous clear_city() may have
    # purged the underlying materials/meshes -> stale RNA pointers)
    MATLIB.clear()
    FRAME_MESHES.clear()
    PROP_MESHES.clear()
    RNG = random.Random(ARGS["seed"])
    STATS = dict(buildings=0, windows=0, window_polys=0, landmark=0,
                 lots=0, plazas=0, parking=0, carriers=0,
                 archetypes={}, districts={})
    _T0 = time.perf_counter()

    setup_collections()
    build_materials()
    build_window_frames()
    build_prop_meshes()
    compute_layout(preset)

    bx, by = CITY["bx"], CITY["by"]
    log("generating city %s: %dx%d blocks, scale %.2f" %
        (preset_name, bx, by, scale))
    bidx = 0
    for j in range(by):
        for i in range(bx):
            bidx = generate_block(i, j, preset, scale, bidx)
    log("blocks done: %d buildings" % STATS["buildings"])
    generate_streets(preset, scale)
    generate_ground()
    generate_park(preset, scale)
    generate_suspension_bridge()
    generate_truss_bridge()
    generate_viaduct()
    scatter_props(preset, scale)
    setup_scene_viewport(preset_name)

    gen_time = time.perf_counter() - _T0
    stats = collect_stats()
    scene = bpy.context.scene
    scene["NYC_preset"] = preset_name
    scene["NYC_scale"] = float(scale)
    scene["NYC_REPORT"] = {k: (float(v) if isinstance(v, (int, float)) else str(v))
                           for k, v in stats.items()}
    report_txt = print_report(preset_name, scale, stats, gen_time)
    return report_txt, stats, gen_time


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1:]
    else:
        # plain python execution or blender without separator
        argv = argv[1:]
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--preset" and i + 1 < len(argv):
            ARGS["preset"] = argv[i + 1].upper(); i += 2
        elif a == "--out" and i + 1 < len(argv):
            ARGS["out"] = argv[i + 1]; i += 2
        elif a == "--scale" and i + 1 < len(argv):
            try:
                ARGS["scale"] = min(1.5, max(0.25, float(argv[i + 1])))
            except ValueError:
                pass
            i += 2
        elif a == "--seed" and i + 1 < len(argv):
            try:
                ARGS["seed"] = int(argv[i + 1])
            except ValueError:
                pass
            i += 2
        elif a == "--no-save":
            ARGS["save"] = False; i += 1
        elif a == "--no-bridges":
            ARGS["bridges"] = False; i += 1
        elif a == "--no-park":
            ARGS["park"] = False; i += 1
        elif a == "--verify":
            ARGS["verify"] = True; i += 1
        elif a == "--force":
            ARGS["force"] = True; i += 1
        else:
            i += 1
    if ARGS["preset"] not in PRESETS:
        print("[NYC] unknown preset '%s' — using %s" %
              (ARGS["preset"], DEFAULT_PRESET))
        ARGS["preset"] = DEFAULT_PRESET


def verify_instances():
    """Headless verification: count evaluated dupli instances and check a
    sample matrix orientation."""
    deps = bpy.context.evaluated_depsgraph_get()
    deps.update()
    n = 0
    sample_rows = None
    sample_name = None
    sample_parent = None
    for inst in deps.object_instances:
        if inst.is_instance:
            n += 1
            if sample_rows is None and "WI_Unit" in inst.instance_object.name:
                m = inst.matrix_world          # copy values NOW (RNA is
                sample_rows = [list(r) for r in m]     # invalidated later)
                sample_name = inst.instance_object.name
                sample_parent = inst.parent.name if inst.parent else "?"
    print("[NYC VERIFY] evaluated window instances: %d" % n)
    car_faces = 0
    for me in bpy.data.meshes:
        if me.name.startswith("WI_Car_"):
            car_faces += len(me.polygons)
    print("[NYC VERIFY] carrier glass quads: %d (generated count: %d)"
          % (car_faces, STATS["windows"]))
    if sample_rows is not None:
        print("[NYC VERIFY] sample instance of %s (parent %s):"
              % (sample_name, sample_parent))
        for r in sample_rows:
            print("     ", [round(x, 4) for x in r])
    print("[NYC VERIFY] carriers in scene: %d" % STATS["carriers"])


def main():
    parse_args()
    t_start = time.perf_counter()
    log("=" * 70)
    log("NYC VIEWPORT EXTREME — preset %s, Blender %s, background=%s"
        % (ARGS["preset"], bpy.app.version_string, bpy.app.background))
    log("=" * 70)
    # if the city already exists in this file, just restore the UI panel
    existing = [c for c in bpy.data.collections if c.name.startswith("NYC_")]
    if existing and not ARGS["force"]:
        register_ui()
        try:
            bpy.context.scene.nyc_preset = ARGS["preset"]
        except Exception:
            pass
        log("existing NYC city detected (%d collections) — benchmark panel "
            "restored, nothing regenerated." % len(existing))
        log("Use 'Rebuild City' in the sidebar (or run with --force) to "
            "regenerate.")
        return
    clear_scene_defaults()
    report_txt, stats, gen_time = generate_city(ARGS["preset"])
    if ARGS["verify"]:
        verify_instances()
    save_blend(ARGS["preset"], report_txt)
    register_ui()
    log("TOTAL TIME: %.1f s" % (time.perf_counter() - t_start))
    log("DONE. The city is live in the 3D viewport — switch to Material Preview.")


if __name__ == "__main__":
    main()
