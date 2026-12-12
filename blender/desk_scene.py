"""BriefReady 3D desk: props for the scroll-driven landing section (site/desk3d.js).

Builds the static props in Blender 5.3 with the data API (bmesh, no viewport operators), bakes the
procedural walnut and leather materials to textures, and exports one GLB. Papers, index cards,
redaction strips and cords are built in the browser, because they carry text.

    blender --background --factory-startup --python blender/desk_scene.py -- --out site/desk [--preview out.png]

Units: 1 = 1 m. Z up here; the GLB is Y up (three.js). The desk top surface is at z = 0.
Every animated prop has its origin where the browser needs it (the stamp at its rubber face, the pin at its tip).
"""
import argparse
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

SKILLS = os.path.expanduser('~/.claude/skills')
sys.path.insert(0, os.path.join(SKILLS, 'blender-texture-baking', 'scripts'))

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument('--out', default='site/desk')
ap.add_argument('--preview', default='')
ap.add_argument('--res', type=int, default=2048)
ap.add_argument('--samples', type=int, default=8)
args = ap.parse_args(argv)
OUT = os.path.abspath(args.out)
TEX = os.path.join(os.path.dirname(os.path.abspath(__file__)), '_bake')  # baked PNGs, kept out of site/ and git (the GLB embeds JPEG copies)
os.makedirs(TEX, exist_ok=True)

# ---------------------------------------------------------------- scene reset (factory startup: only our data)
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras):
    for d in list(coll):
        coll.remove(d)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1.0


# ---------------------------------------------------------------- materials
def lin(hex_):
    h = hex_.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def principled(m):
    return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def mat(name, color, rough, metal=0.0, emit=None, emit_strength=0.0, coat=0.0):
    m = bpy.data.materials.new(name)
    b = principled(m)
    b.inputs['Base Color'].default_value = (*lin(color), 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if coat:
        b.inputs['Coat Weight'].default_value = coat
    if emit:
        b.inputs['Emission Color'].default_value = (*lin(emit), 1)
        b.inputs['Emission Strength'].default_value = emit_strength
    return m


class NB:
    """Tiny node-graph builder."""

    def __init__(self, m):
        self.nt = m.node_tree
        self.x = -1600

    def n(self, kind, **props):
        node = self.nt.nodes.new(kind)
        node.location = (self.x, 0)
        self.x += 160
        for k, v in props.items():
            setattr(node, k, v)
        return node

    def link(self, a, b):
        self.nt.links.new(a, b)


def walnut():
    m = bpy.data.materials.new('M_Walnut')
    g = NB(m)
    b = principled(m)
    tc = g.n('ShaderNodeTexCoord')
    obj = tc.outputs['Object']
    # Domain warp so the grain wanders like real figure.
    warp = g.n('ShaderNodeTexNoise')
    warp.inputs['Scale'].default_value = 1.3
    warp.inputs['Detail'].default_value = 4.0
    g.link(obj, warp.inputs['Vector'])
    mixv = g.n('ShaderNodeVectorMath', operation='MULTIPLY_ADD')
    g.link(warp.outputs['Color'], mixv.inputs[0])
    mixv.inputs[1].default_value = (0.01, 0.07, 0.0)
    g.link(obj, mixv.inputs[2])
    # Coarse figure and fine growth lines; bands run along X (the long side of the desk).
    coarse = g.n('ShaderNodeTexWave', wave_type='BANDS', bands_direction='Y', wave_profile='SIN')
    coarse.inputs['Scale'].default_value = 5.0
    coarse.inputs['Distortion'].default_value = 2.2
    coarse.inputs['Detail'].default_value = 2.0
    coarse.inputs['Detail Scale'].default_value = 1.5
    g.link(mixv.outputs['Vector'], coarse.inputs['Vector'])
    fine = g.n('ShaderNodeTexWave', wave_type='BANDS', bands_direction='Y', wave_profile='SAW')
    fine.inputs['Scale'].default_value = 120.0
    fine.inputs['Distortion'].default_value = 3.0
    fine.inputs['Detail'].default_value = 2.0
    g.link(mixv.outputs['Vector'], fine.inputs['Vector'])
    # Pores: noise stretched along the grain.
    pmap = g.n('ShaderNodeMapping')
    pmap.inputs['Scale'].default_value = (70.0, 1100.0, 70.0)
    g.link(mixv.outputs['Vector'], pmap.inputs['Vector'])
    pores = g.n('ShaderNodeTexNoise')
    pores.inputs['Scale'].default_value = 1.0
    pores.inputs['Detail'].default_value = 1.0
    g.link(pmap.outputs['Vector'], pores.inputs['Vector'])
    pore_r = g.n('ShaderNodeMapRange')
    pore_r.inputs['From Min'].default_value = 0.30
    pore_r.inputs['From Max'].default_value = 0.40
    g.link(pores.outputs['Fac'], pore_r.inputs['Value'])
    # Three boards: each gets its own tone; a hairline groove between them.
    sep = g.n('ShaderNodeSeparateXYZ')
    g.link(obj, sep.inputs['Vector'])
    by = g.n('ShaderNodeMath', operation='MULTIPLY')
    by.inputs[1].default_value = 2.75
    g.link(sep.outputs['Y'], by.inputs[0])
    board = g.n('ShaderNodeMath', operation='FLOOR')
    g.link(by.outputs[0], board.inputs[0])
    wn = g.n('ShaderNodeTexWhiteNoise', noise_dimensions='1D')
    g.link(board.outputs[0], wn.inputs['W'])
    frac = g.n('ShaderNodeMath', operation='FRACT')
    g.link(by.outputs[0], frac.inputs[0])
    edge = g.n('ShaderNodeMath', operation='PINGPONG')
    edge.inputs[1].default_value = 0.5
    g.link(frac.outputs[0], edge.inputs[0])
    groove = g.n('ShaderNodeMapRange')
    groove.inputs['From Min'].default_value = 0.0
    groove.inputs['From Max'].default_value = 0.004
    g.link(edge.outputs[0], groove.inputs['Value'])
    smap = g.n('ShaderNodeMapping')
    smap.inputs['Scale'].default_value = (1.5, 34.0, 1.5)
    g.link(mixv.outputs['Vector'], smap.inputs['Vector'])
    streak = g.n('ShaderNodeTexNoise')
    streak.inputs['Scale'].default_value = 1.0
    streak.inputs['Detail'].default_value = 5.0
    g.link(smap.outputs['Vector'], streak.inputs['Vector'])
    # Tone = coarse figure + fine lines + long streaks, shifted per board.
    t1 = g.n('ShaderNodeMath', operation='MULTIPLY_ADD')
    g.link(coarse.outputs['Fac'], t1.inputs[0])
    t1.inputs[1].default_value = 0.3
    g.link(fine.outputs['Fac'], t1.inputs[2])
    t1a = g.n('ShaderNodeMath', operation='MULTIPLY')
    t1a.inputs[1].default_value = 0.45
    g.link(t1.outputs[0], t1a.inputs[0])
    t1b = g.n('ShaderNodeMath', operation='MULTIPLY_ADD')
    g.link(streak.outputs['Fac'], t1b.inputs[0])
    t1b.inputs[1].default_value = 0.6
    g.link(t1a.outputs[0], t1b.inputs[2])
    t2 = g.n('ShaderNodeMath', operation='MULTIPLY_ADD')
    g.link(wn.outputs['Value'], t2.inputs[0])
    t2.inputs[1].default_value = 0.14
    g.link(t1b.outputs[0], t2.inputs[2])
    ramp = g.n('ShaderNodeValToRGB')
    cr = ramp.color_ramp
    cr.elements[0].position, cr.elements[0].color = 0.25, (*lin('#211108'), 1)
    cr.elements[1].position, cr.elements[1].color = 0.85, (*lin('#6e4426'), 1)
    e = cr.elements.new(0.52)
    e.color = (*lin('#422616'), 1)
    g.link(t2.outputs[0], ramp.inputs['Fac'])
    # Pores and grooves darken the colour.
    dark = g.n('ShaderNodeMath', operation='MULTIPLY')
    g.link(pore_r.outputs['Result'], dark.inputs[0])
    g.link(groove.outputs['Result'], dark.inputs[1])
    darkm = g.n('ShaderNodeMapRange')
    darkm.inputs['To Min'].default_value = 0.55
    darkm.inputs['To Max'].default_value = 1.0
    g.link(dark.outputs[0], darkm.inputs['Value'])
    col = g.n('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY')
    col.inputs['Factor'].default_value = 1.0
    g.link(ramp.outputs['Color'], col.inputs[6])
    g.link(darkm.outputs['Result'], col.inputs[7])
    g.link(col.outputs[2], b.inputs['Base Color'])
    # Roughness: satin finish, pores and grooves rougher.
    rough = g.n('ShaderNodeMapRange')
    rough.inputs['From Min'].default_value = 1.0
    rough.inputs['From Max'].default_value = 0.0
    rough.inputs['To Min'].default_value = 0.34
    rough.inputs['To Max'].default_value = 0.62
    g.link(dark.outputs[0], rough.inputs['Value'])
    g.link(rough.outputs['Result'], b.inputs['Roughness'])
    # Bump from pores, fine lines and grooves.
    bh = g.n('ShaderNodeMath', operation='MULTIPLY_ADD')
    g.link(fine.outputs['Fac'], bh.inputs[0])
    bh.inputs[1].default_value = 0.25
    g.link(dark.outputs[0], bh.inputs[2])
    bump = g.n('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.35
    bump.inputs['Distance'].default_value = 0.0004
    g.link(bh.outputs[0], bump.inputs['Height'])
    g.link(bump.outputs['Normal'], b.inputs['Normal'])
    return m


def leather():
    m = bpy.data.materials.new('M_Leather')
    g = NB(m)
    b = principled(m)
    tc = g.n('ShaderNodeTexCoord')
    vor = g.n('ShaderNodeTexVoronoi', feature='F1')
    vor.inputs['Scale'].default_value = 420.0
    g.link(tc.outputs['Object'], vor.inputs['Vector'])
    nz = g.n('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 18.0
    nz.inputs['Detail'].default_value = 6.0
    g.link(tc.outputs['Object'], nz.inputs['Vector'])
    ramp = g.n('ShaderNodeValToRGB')
    cr = ramp.color_ramp
    cr.elements[0].position, cr.elements[0].color = 0.25, (*lin('#6e3f1d'), 1)
    cr.elements[1].position, cr.elements[1].color = 0.75, (*lin('#a26a3a'), 1)
    g.link(nz.outputs['Fac'], ramp.inputs['Fac'])
    g.link(ramp.outputs['Color'], b.inputs['Base Color'])
    rr = g.n('ShaderNodeMapRange')
    rr.inputs['To Min'].default_value = 0.42
    rr.inputs['To Max'].default_value = 0.68
    g.link(vor.outputs['Distance'], rr.inputs['Value'])
    g.link(rr.outputs['Result'], b.inputs['Roughness'])
    bump = g.n('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.45
    bump.inputs['Distance'].default_value = 0.0006
    g.link(vor.outputs['Distance'], bump.inputs['Height'])
    g.link(bump.outputs['Normal'], b.inputs['Normal'])
    return m


M = {
    'walnut': walnut(),
    'leather': leather(),
    'brass': mat('M_Brass', '#c99a4b', 0.26, 1.0),
    'brass_dark': mat('M_BrassInner', '#a37a36', 0.38, 1.0),
    'bulb': mat('M_Bulb', '#fff1d6', 0.2, 0.0, emit='#ffcf96', emit_strength=6.0),
    'ceramic': mat('M_Ceramic', '#e9e0d0', 0.28, coat=0.3),
    'coffee': mat('M_Coffee', '#2e190d', 0.08),
    'charcoal_ceramic': mat('M_CharcoalCeramic', '#232020', 0.45),
    'pencil': mat('M_Pencil', '#1f1d1b', 0.5),
    'pencil_wood': mat('M_PencilWood', '#d9b48a', 0.7),
    'graphite': mat('M_Graphite', '#2a2a2a', 0.35, 0.6),
    'wood_handle': mat('M_StampHandle', '#5a321a', 0.38, coat=0.4),
    'rubber': mat('M_Rubber', '#5c1717', 0.85),
    'tin': mat('M_Tin', '#2b2a2c', 0.45, 0.8),
    'ink_pad': mat('M_InkPad', '#2a1435', 0.9),
    'crimson': mat('M_Crimson', '#b0182a', 0.18, coat=0.6),
    'steel': mat('M_Steel', '#c8c8c8', 0.22, 1.0),
    'book': mat('M_Book', '#3b2a22', 0.62),
    'book_label': mat('M_BookLabel', '#cdbb98', 0.7),
    'pages': mat('M_Pages', '#ece3cf', 0.85),
    'pen_body': mat('M_PenBody', '#121212', 0.2, coat=0.6),
    'glass': mat('M_InkGlass', '#14110f', 0.06, coat=0.5),
    'leather_dark': mat('M_LeatherDark', '#4f2c15', 0.55),
    # Phone: anodised graphite frame, black glass front (the browser draws the chat screen on top).
    'phone_frame': mat('M_PhoneFrame', '#4a4845', 0.32, 0.9),
    'phone_glass': mat('M_PhoneGlass', '#07080a', 0.04, coat=1.0),
    'phone_button': mat('M_PhoneButton', '#5a5754', 0.28, 0.9),
}


# ---------------------------------------------------------------- geometry helpers (bmesh only)
class Part:
    """Accumulates geometry for one object, with a material per part."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.mats = []

    def _tag(self, before, material):
        if material not in self.mats:
            self.mats.append(material)
        idx = self.mats.index(material)
        for f in self.bm.faces:
            if f not in before:
                f.material_index = idx

    def box(self, size, center=(0, 0, 0), material=None, bevel=0.0, segments=3, rot=None):
        before = set(self.bm.faces)
        mtx = Matrix.Translation(center) @ (rot.to_4x4() if rot else Matrix()) @ Matrix.Diagonal((*size, 1))
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=mtx)
        if bevel > 0:
            vs = set(res['verts'])
            edges = [e for e in self.bm.edges if e.verts[0] in vs and e.verts[1] in vs]
            bmesh.ops.bevel(self.bm, geom=edges, offset=bevel, segments=segments, profile=0.5, affect='EDGES', clamp_overlap=True)
        self._tag(before, material)

    def lathe(self, profile, material, segs=48, matrix=Matrix(), closed=False):
        """profile: [(r, z), ...] in the XZ plane, spun around Z."""
        before = set(self.bm.faces)
        tmp = bmesh.new()
        vs = [tmp.verts.new((r, 0.0, z)) for r, z in profile]
        es = [tmp.edges.new((vs[i], vs[i + 1])) for i in range(len(vs) - 1)]
        if closed:
            es.append(tmp.edges.new((vs[-1], vs[0])))
        bmesh.ops.spin(tmp, geom=vs + es, cent=(0, 0, 0), axis=(0, 0, 1), angle=math.tau, steps=segs, use_merge=True)
        bmesh.ops.remove_doubles(tmp, verts=tmp.verts, dist=1e-6)
        bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
        bmesh.ops.transform(tmp, matrix=matrix, verts=tmp.verts)
        me = bpy.data.meshes.new('_tmp')
        tmp.to_mesh(me)
        tmp.free()
        self.bm.from_mesh(me)
        bpy.data.meshes.remove(me)
        self._tag(before, material)

    def cyl(self, p1, p2, r, material, segs=24, r2=None):
        p1, p2 = Vector(p1), Vector(p2)
        d = p2 - p1
        rot = d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        mtx = Matrix.Translation((p1 + p2) / 2) @ rot
        before = set(self.bm.faces)
        bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r, radius2=r if r2 is None else r2,
                              depth=d.length, matrix=mtx)
        self._tag(before, material)

    def sphere(self, c, r, material, u=24, v=16, scale=(1, 1, 1)):
        before = set(self.bm.faces)
        bmesh.ops.create_uvsphere(self.bm, u_segments=u, v_segments=v, radius=r,
                                  matrix=Matrix.Translation(c) @ Matrix.Diagonal((*scale, 1)))
        self._tag(before, material)

    def torus(self, R, r, material, matrix=Matrix(), arc=math.tau, segs=40, rsegs=12):
        prof = [(R + r * math.cos(a), r * math.sin(a)) for a in [i * math.tau / rsegs for i in range(rsegs)]]
        before = set(self.bm.faces)
        tmp = bmesh.new()
        vs = [tmp.verts.new((x, 0.0, z)) for x, z in prof]
        es = [tmp.edges.new((vs[i], vs[(i + 1) % len(vs)])) for i in range(len(vs))]
        bmesh.ops.spin(tmp, geom=vs + es, cent=(0, 0, 0), axis=(0, 0, 1), angle=arc, steps=segs, use_merge=abs(arc - math.tau) < 1e-6)
        bmesh.ops.remove_doubles(tmp, verts=tmp.verts, dist=1e-6)
        if abs(arc - math.tau) > 1e-6:
            bmesh.ops.holes_fill(tmp, edges=tmp.edges, sides=0)
        bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
        bmesh.ops.transform(tmp, matrix=matrix, verts=tmp.verts)
        me = bpy.data.meshes.new('_tmp')
        tmp.to_mesh(me)
        tmp.free()
        self.bm.from_mesh(me)
        bpy.data.meshes.remove(me)
        self._tag(before, material)

    def finish(self, location=(0, 0, 0), smooth_angle=35.0, uv='box', uv_scale=1.0):
        bm = self.bm
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        lim = math.radians(smooth_angle)
        for f in bm.faces:
            f.smooth = True
        for e in bm.edges:
            if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > lim:
                e.smooth = False
        if uv:
            box_uv(bm, uv_scale)
        me = bpy.data.meshes.new(self.name)
        bm.to_mesh(me)
        bm.free()
        for m in self.mats:
            me.materials.append(M[m] if isinstance(m, str) else m)
        ob = bpy.data.objects.new(self.name, me)
        scene.collection.objects.link(ob)
        ob.location = location
        return ob


def box_uv(bm, scale=None):
    """Box projection inside 0..1: top/bottom faces fill the left 60%, front/back and left/right faces get
    their own regions on the right. Faces sharing an axis overlap, which is fine for position-based materials."""
    layer = bm.loops.layers.uv.verify()
    lo = Vector([min(v.co[i] for v in bm.verts) for i in range(3)])
    hi = Vector([max(v.co[i] for v in bm.verts) for i in range(3)])
    size = max((hi - lo).x, (hi - lo).y, (hi - lo).z, 1e-6)
    regions = {2: (0.0, 0.0, 0.6), 1: (0.62, 0.0, 0.38), 0: (0.62, 0.5, 0.38)}  # u0, v0, extent
    for f in bm.faces:
        n = f.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        u0, v0, ext = regions[ax]
        a, b = [(0, 1), (0, 2), (1, 2)][2 - ax]
        for loop in f.loops:
            p = (loop.vert.co - lo) / size
            loop[layer].uv = (u0 + min(p[a], 0.999) * ext * 0.98, v0 + min(p[b], 0.999) * ext * 0.98)


def desk_uv(bm, w, d, t):
    """Desk: the top fills the texture; edges and underside go in a strip along the bottom (they are dark and small)."""
    layer = bm.loops.layers.uv.verify()
    top_h = d / w  # top keeps its aspect ratio: u in 0..1, v in 0.18..0.18+top_h
    v0 = 0.20
    for f in bm.faces:
        n = f.normal
        for loop in f.loops:
            co = loop.vert.co
            if n.z > 0.5:
                u, v = (co.x + w / 2) / w, v0 + (co.y + d / 2) / w
            elif n.z < -0.5:
                u, v = (co.x + w / 2) / w * 0.3, 0.005 + (co.y + d / 2) / w * 0.3
            elif abs(n.y) >= abs(n.x):
                side = 0 if n.y < 0 else 1
                u, v = 0.31 + 0.68 * (co.x + w / 2) / w, 0.002 + side * 0.05 + 0.04 * (co.z + t + 0.005) / (t + 0.01)
            else:
                side = 0 if n.x < 0 else 1
                u, v = 0.31 + 0.68 * (co.y + d / 2) / w, 0.10 + side * 0.05 + 0.04 * (co.z + t + 0.005) / (t + 0.01)
            loop[layer].uv = (u, v)


# ---------------------------------------------------------------- props
W, D, T = 1.9, 1.1, 0.045

desk = Part('Desk')
desk.box((W, D, T), (0, 0, -T / 2), 'walnut', bevel=0.004, segments=3)
desk_ob_bm = desk.bm
desk_uv(desk_ob_bm, W, D, T)
# Second UV map for the baked lightmap (glTF TEXCOORD_1, three.js uv1): the top surface fills 0..1;
# the edges and underside all sample one fully lit texel in the corner.
lm_layer = desk_ob_bm.loops.layers.uv.new('LM')
for f in desk_ob_bm.faces:
    for loop in f.loops:
        co = loop.vert.co
        if f.normal.z > 0.5:
            loop[lm_layer].uv = (0.004 + 0.992 * (co.x + W / 2) / W, 0.004 + 0.992 * (co.y + D / 2) / D)
        else:
            loop[lm_layer].uv = (0.9995, 0.9995)
desk_ob = desk.finish(uv=None)

# Brass desk lamp, upper right. Base, a two-part arm, and a dome shade aimed down-left at the desk.
lamp = Part('Lamp')
base_c = Vector((0.66, 0.34, 0.0))
lamp.lathe([(0.0, 0.0), (0.095, 0.0), (0.098, 0.004), (0.096, 0.014), (0.085, 0.020), (0.03, 0.024), (0.0, 0.024)], 'brass', segs=64)
lamp.cyl((0, 0, 0.022), (0, 0, 0.05), 0.012, 'brass')
lamp.sphere((0, 0, 0.055), 0.016, 'brass')
elbow = Vector((-0.06, -0.05, 0.40))
lamp.cyl((0, 0, 0.055), elbow, 0.0075, 'brass', segs=16)
lamp.cyl((0.018, 0.0, 0.055), elbow + Vector((0.018, 0, 0)), 0.004, 'brass', segs=12)
lamp.sphere(elbow, 0.017, 'brass')
head = Vector((-0.24, -0.20, 0.44))
lamp.cyl(elbow, head, 0.0075, 'brass', segs=16)
lamp.sphere(head, 0.014, 'brass')
# Shade: open dome with thickness, axis pointing at the desk target.
target = Vector((-0.55, -0.45, 0.0))  # relative to the lamp base: the middle of the desk
axis = (target - head).normalized()
rot = axis.to_track_quat('-Z', 'Y').to_matrix().to_4x4()
shade_m = Matrix.Translation(head + axis * 0.05) @ rot
prof_out = [(0.0, 0.075), (0.03, 0.072), (0.06, 0.055), (0.085, 0.02), (0.1, -0.03), (0.104, -0.05)]
prof_in = [(0.1, -0.05), (0.096, -0.03), (0.081, 0.018), (0.056, 0.05), (0.028, 0.066), (0.0, 0.069)]
lamp.lathe(prof_out + prof_in, 'brass', segs=64, matrix=shade_m)
lamp.sphere(shade_m @ Vector((0, 0, 0.0)), 0.03, 'bulb')
lamp_ob = lamp.finish(base_c, uv=None)
lamp_head_world = base_c + head + axis * 0.05

# Coffee cup on a leather coaster, upper left.
cup = Part('Cup')
cup.box((0.13, 0.13, 0.006), (0, 0, 0.003), 'leather_dark', bevel=0.012, segments=4)
cup.lathe([(0.0, 0.006), (0.035, 0.006), (0.040, 0.010), (0.044, 0.05), (0.046, 0.082), (0.0435, 0.083), (0.041, 0.05),
           (0.036, 0.016), (0.0, 0.016)], 'ceramic', segs=56)
cup.lathe([(0.0, 0.066), (0.0415, 0.066), (0.0, 0.066)], 'coffee', segs=56)
cup.torus(0.022, 0.0055, 'ceramic', matrix=Matrix.Translation((0.052, 0, 0.046)) @ Matrix.Rotation(math.pi / 2, 4, 'X'), arc=math.pi * 1.25, segs=24)
cup_ob = cup.finish((-0.74, 0.34, 0.0))

# Brass paperclip dish, top middle.
dish = Part('Dish')
dish.lathe([(0.0, 0.0), (0.05, 0.0), (0.062, 0.012), (0.066, 0.016), (0.063, 0.017), (0.056, 0.011), (0.0, 0.004)], 'brass', segs=56)
dish.torus(0.016, 0.0012, 'steel', matrix=Matrix.Translation((0.005, 0.0, 0.0055)) @ Matrix.Diagonal((1.0, 0.45, 1.0, 1.0)), segs=32, rsegs=6)
dish_ob = dish.finish((-0.26, 0.44, 0.0))

# Pencil cup with a pencil and a pen.
pc = Part('PencilCup')
pc.lathe([(0.0, 0.0), (0.036, 0.0), (0.040, 0.006), (0.041, 0.085), (0.037, 0.086), (0.035, 0.012), (0.0, 0.012)], 'charcoal_ceramic', segs=48)
pc.cyl((0.008, 0.004, 0.02), (0.03, 0.03, 0.185), 0.0038, 'pencil', segs=6)
pc.cyl((0.03, 0.03, 0.185), (0.032, 0.032, 0.2), 0.0038, 'pencil_wood', segs=6, r2=0.0008)
pc.cyl((-0.01, -0.006, 0.02), (-0.04, -0.012, 0.17), 0.0045, 'brass', segs=16)
pc_ob = pc.finish((0.32, 0.40, 0.0))

# Leather tray, lower right: base, flared walls, piping along the rim, brass snaps at the corners.
tray = Part('Tray')
TW, TD, TH = 0.32, 0.22, 0.032
tray.box((TW, TD, 0.005), (0, 0, 0.0025), 'leather', bevel=0.002, segments=2)
for sx, sy, w_, d_ in ((0, -1, TW, 0.005), (0, 1, TW, 0.005), (-1, 0, 0.005, TD), (1, 0, 0.005, TD)):
    tilt = math.radians(14)
    rot = Matrix.Rotation(-tilt * sy, 3, 'X') if sy else Matrix.Rotation(tilt * sx, 3, 'Y')
    c = (sx * (TW / 2 + 0.004), sy * (TD / 2 + 0.004), TH / 2 + 0.002)
    tray.box((w_, d_, TH), c, 'leather', bevel=0.0018, segments=2, rot=rot)
    tray.box((w_ * (0.98 if sy else 1), d_ * (1 if sy else 0.98), 0.004), (c[0] + sx * 0.004, c[1] + sy * 0.004, TH + 0.002), 'leather_dark', bevel=0.0015, segments=2)
for sx in (-1, 1):
    for sy in (-1, 1):
        tray.cyl((sx * (TW / 2 + 0.002), sy * (TD / 2 + 0.002), TH * 0.62), (sx * (TW / 2 + 0.012), sy * (TD / 2 + 0.012), TH * 0.62), 0.006, 'brass', segs=20)
tray_ob = tray.finish((0.47, -0.30, 0.0), uv='box', uv_scale=2.0)

# Stamp, origin at the rubber face (the browser presses it down onto cards).
stamp = Part('Stamp')
stamp.box((0.062, 0.042, 0.004), (0, 0, 0.002), 'rubber', bevel=0.001, segments=2)
stamp.box((0.066, 0.046, 0.016), (0, 0, 0.012), 'wood_handle', bevel=0.003, segments=3)
stamp.lathe([(0.0, 0.020), (0.016, 0.020), (0.016, 0.03), (0.0125, 0.034), (0.0, 0.034)], 'brass', segs=40)
stamp.lathe([(0.0, 0.034), (0.010, 0.034), (0.008, 0.06), (0.011, 0.085), (0.020, 0.10), (0.021, 0.112), (0.014, 0.122), (0.0, 0.124)], 'wood_handle', segs=40)
stamp_ob = stamp.finish((0.20, -0.40, 0.0))

# Ink pad tin.
pad = Part('InkPad')
pad.box((0.11, 0.07, 0.011), (0, 0, 0.0055), 'tin', bevel=0.004, segments=3)
pad.box((0.098, 0.058, 0.002), (0, 0, 0.0112), 'ink_pad', bevel=0.002, segments=2)
pad_ob = pad.finish((0.20, -0.47, 0.0))

# Push pin, origin at the needle tip.
pin = Part('Pin')
pin.cyl((0, 0, 0.0), (0, 0, 0.014), 0.0007, 'steel', segs=10, r2=0.0009)
pin.lathe([(0.0, 0.014), (0.007, 0.014), (0.007, 0.016), (0.0035, 0.018), (0.0035, 0.024), (0.0, 0.024)], 'crimson', segs=32)
pin.sphere((0, 0, 0.031), 0.0095, 'crimson', u=32, v=20)
pin_ob = pin.finish((0.0, 0.18, 0.0))

# Notebook, lower left.
nb = Part('Notebook')
nb.box((0.165, 0.225, 0.004), (0, 0, 0.002), 'book', bevel=0.002, segments=2)
nb.box((0.158, 0.217, 0.018), (0.002, 0, 0.013), 'pages', bevel=0.001, segments=1)
nb.box((0.165, 0.225, 0.004), (0, 0, 0.024), 'book', bevel=0.002, segments=2)
nb.box((0.006, 0.225, 0.026), (-0.0815, 0, 0.013), 'book', bevel=0.003, segments=3)
nb.box((0.07, 0.035, 0.0008), (0.01, 0.05, 0.0264), 'book_label')
nb.box((0.004, 0.226, 0.0262), (0.06, 0, 0.0131), 'leather_dark')
nb_ob = nb.finish((-0.70, -0.36, 0.0))
nb_ob.rotation_euler.z = math.radians(-8)

# Fountain pen and inkwell, right.
pen = Part('Pen')
pen.cyl((0, 0, 0.006), (0.11, 0, 0.006), 0.0055, 'pen_body', segs=24)
pen.cyl((0.11, 0, 0.006), (0.145, 0, 0.006), 0.0055, 'brass', segs=24, r2=0.0016)
pen.cyl((-0.03, 0, 0.006), (0, 0, 0.006), 0.0058, 'pen_body', segs=24)
pen.box((0.03, 0.002, 0.0015), (-0.01, 0.0062, 0.009), 'brass')
pen_ob = pen.finish((0.62, -0.06, 0.0))
pen_ob.rotation_euler.z = math.radians(118)

ink = Part('Inkwell')
ink.box((0.05, 0.05, 0.04), (0, 0, 0.02), 'glass', bevel=0.006, segments=3)
ink.lathe([(0.0, 0.04), (0.012, 0.04), (0.012, 0.052), (0.0, 0.052)], 'tin', segs=24)
ink_ob = ink.finish((0.78, 0.02, 0.0))

# Smartphone lying face up, left of the request sheet: the client's message arrives here (the browser draws the
# chat screen as a plane on the glass). Body from a rounded-rectangle outline, extruded, with soft top and
# bottom edges; a glass front inset from the frame; volume and power buttons on the sides.
PH_W, PH_H, PH_T, PH_R = 0.0716, 0.1466, 0.0080, 0.0118


def rounded_rect(bm, w, h, r, z, segs=10):
    pts = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(segs + 1):
            a = math.radians(a0 + 90 * i / segs)
            pts.append(bm.verts.new((cx + r * math.cos(a), cy + r * math.sin(a), z)))
    return bm.faces.new(pts)


phone = Part('Phone')
before = set(phone.bm.faces)
face = rounded_rect(phone.bm, PH_W, PH_H, PH_R, 0.0)
ext = bmesh.ops.extrude_face_region(phone.bm, geom=[face])
top_verts = [v for v in ext['geom'] if isinstance(v, bmesh.types.BMVert)]
bmesh.ops.translate(phone.bm, verts=top_verts, vec=(0, 0, PH_T))
bmesh.ops.recalc_face_normals(phone.bm, faces=phone.bm.faces)
for f_ in phone.bm.faces:
    f_.normal_update()
rim = [e for e in phone.bm.edges if all(abs(v.co.z) < 1e-6 or abs(v.co.z - PH_T) < 1e-6 for v in e.verts)
       and abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-6 and len(e.link_faces) == 2
       and any(abs(f.normal.z) < 0.5 for f in e.link_faces)]
bmesh.ops.bevel(phone.bm, geom=rim, offset=0.0026, segments=4, profile=0.5, affect='EDGES', clamp_overlap=True)
phone._tag(before, 'phone_frame')
before = set(phone.bm.faces)
glass = rounded_rect(phone.bm, PH_W - 0.0016, PH_H - 0.0016, PH_R - 0.0008, PH_T + 0.00002)
glass.normal_update()
phone._tag(before, 'phone_glass')
for y0, y1 in ((0.030, 0.048), (0.012, 0.026)):  # volume buttons, left side
    phone.box((0.0010, y1 - y0, 0.0026), (-PH_W / 2 - 0.0004, y0, PH_T / 2), 'phone_button', bevel=0.0004, segments=2)
phone.box((0.0010, 0.026, 0.0026), (PH_W / 2 + 0.0004, 0.028, PH_T / 2), 'phone_button', bevel=0.0004, segments=2)  # power
phone_ob = phone.finish((-0.52, -0.10, 0.0), smooth_angle=50.0, uv=None)
phone_ob.rotation_euler.z = math.radians(14)

PROPS = [desk_ob, lamp_ob, cup_ob, dish_ob, pc_ob, tray_ob, stamp_ob, pad_ob, pin_ob, nb_ob, pen_ob, ink_ob, phone_ob]
bpy.context.view_layer.update()

# ---------------------------------------------------------------- bake the procedural materials to textures
import bake_maps  # noqa: E402


def bake_to_images(ob, res, prefix):
    r = bake_maps.run(low=ob.name, maps=['basecolor', 'roughness', 'normal'], res=res, samples=args.samples, margin_px=8,
                      out=TEX, name=prefix, device='GPU')
    print('bake', ob.name, r.get('device'), list(r['maps']))
    return r


def rewire(material, prefix):
    """Replace the procedural graph with image textures (what glTF can carry)."""
    nt = material.node_tree
    for n in list(nt.nodes):
        if n.type not in ('BSDF_PRINCIPLED', 'OUTPUT_MATERIAL'):
            nt.nodes.remove(n)
    b = principled(material)
    def tex(suffix, non_color):
        img = bpy.data.images[f'T_{prefix}_{suffix}']
        if non_color:
            img.colorspace_settings.name = 'Non-Color'
        n = nt.nodes.new('ShaderNodeTexImage')
        n.image = img
        return n
    bc = tex('BC', False)
    nt.links.new(bc.outputs['Color'], b.inputs['Base Color'])
    rr = tex('R', True)
    nt.links.new(rr.outputs['Color'], b.inputs['Roughness'])
    nn = tex('N', True)
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(nn.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])


bake_to_images(desk_ob, args.res, 'Desk')
rewire(M['walnut'], 'Desk')
bake_to_images(tray_ob, 1024, 'Tray')
rewire(M['leather'], 'Tray')

# ---------------------------------------------------------------- lightmap: lamp shadow + ambient occlusion on the desk
# The browser keeps the lamp as a live light (for the glossy varnish and the moving papers) but no longer
# renders shadows of the static props every frame: their soft shadows and contact occlusion are baked here
# and multiplied into the desk's lighting in a small shader step (site/desk3d-scene.js).
#   R = lamp shadow (1 = lit), G = ambient occlusion (1 = open). Light placement matches the three.js spot.
LAMP_HEAD = Vector((0.394, 0.119, 0.403))   # three.js (0.394, 0.403, -0.119), Y up
LAMP_AIM = Vector((0.11, -0.11, 0.0))       # three.js (0.11, 0, 0.11)
LM_W, LM_H = (2048, 1024) if args.res >= 2048 else (1024, 512)
moving = [stamp_ob, pin_ob]                  # animated in the browser: their shadows stay live
for ob in moving:
    ob.hide_render = True

sc = scene
sc.render.engine = 'CYCLES'
try:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA', 'HIP', 'METAL', 'ONEAPI'):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            if any(d.type == kind for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == kind
                sc.cycles.device = 'GPU'
                break
        except TypeError:
            continue
except Exception as e:  # CPU fallback
    print('GPU setup failed, CPU bake', e)
print('lightmap bake device', sc.cycles.device)

lm_layer_names = [l.name for l in desk_ob.data.uv_layers]
desk_ob.data.uv_layers.active = desk_ob.data.uv_layers['LM']


def bake_pass(kind, samples, name):
    img = bpy.data.images.new(name, LM_W, LM_H, alpha=False, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    nt = M['walnut'].node_tree
    node = nt.nodes.new('ShaderNodeTexImage')
    node.image = img
    nt.nodes.active = node
    sc.cycles.samples = samples
    sc.render.bake.margin = 6
    sc.render.bake.use_clear = True
    for ob in bpy.data.objects:
        ob.select_set(ob == desk_ob)
    bpy.context.view_layer.objects.active = desk_ob
    with bpy.context.temp_override(object=desk_ob, active_object=desk_ob, selected_objects=[desk_ob], selected_editable_objects=[desk_ob]):
        r = bpy.ops.object.bake(type=kind, margin=6, use_clear=True)
    nt.nodes.remove(node)
    print('bake', kind, r)
    return img


# Lamp only, for the shadow pass. A small bulb radius gives a soft penumbra like the old PCF shadow.
spot = bpy.data.lights.new('BakeLamp', 'SPOT')
spot.energy = 40
spot.spot_size = math.radians(140)
spot.spot_blend = 1.0
spot.shadow_soft_size = 0.035
spot_ob = bpy.data.objects.new('BakeLamp', spot)
sc.collection.objects.link(spot_ob)
spot_ob.location = LAMP_HEAD
spot_ob.rotation_euler = (LAMP_AIM - LAMP_HEAD).to_track_quat('-Z', 'Y').to_euler()
lamp_ob.hide_render = True          # the shade would block its own light (the bulb sits inside it)
img_shadow = bake_pass('SHADOW', 192, 'LM_Shadow')
lamp_ob.hide_render = False
# Shadow of the lamp itself (stand and arm) from the room light is part of the AO pass below.
bpy.data.objects.remove(spot_ob, do_unlink=True)

if not sc.world:
    sc.world = bpy.data.worlds.new('BakeWorld')
sc.world.light_settings.distance = 0.14   # contact occlusion: cups, tray and books darken the wood around them
img_ao = bake_pass('AO', 256, 'LM_AO')

desk_ob.data.uv_layers.active = desk_ob.data.uv_layers[lm_layer_names[0]]
for ob in moving:
    ob.hide_render = False

# Pack and save as WebP (small: the maps are soft greyscale gradients).
import numpy as np  # noqa: E402
n = LM_W * LM_H
sh = np.empty(n * 4, dtype=np.float32); img_shadow.pixels.foreach_get(sh)
ao = np.empty(n * 4, dtype=np.float32); img_ao.pixels.foreach_get(ao)
packed = np.zeros(n * 4, dtype=np.float32)
packed[0::4] = np.clip(sh[0::4], 0, 1)
packed[1::4] = np.clip(ao[0::4], 0, 1)
packed[3::4] = 1.0
lm = bpy.data.images.new('T_Desk_LM', LM_W, LM_H, alpha=False)
lm.colorspace_settings.name = 'Non-Color'
lm.pixels.foreach_set(packed)
os.makedirs(OUT, exist_ok=True)
for fmt, ext in (('PNG', 'png'), ('WEBP', 'webp')):
    path = os.path.join(TEX if fmt == 'PNG' else OUT, f'desk-lm.{ext}')
    lm.filepath_raw = path
    lm.file_format = fmt
    if fmt == 'WEBP':
        sc.render.image_settings.quality = 88
    lm.save()
    print('lightmap', path, os.path.getsize(path))
print('lightmap stats', 'shadow mean', round(float(sh[0::4].mean()), 3), 'min', round(float(sh[0::4].min()), 3),
      'ao mean', round(float(ao[0::4].mean()), 3), 'min', round(float(ao[0::4].min()), 3))
sc.render.engine = 'BLENDER_EEVEE'

# ---------------------------------------------------------------- report
tris = 0
for ob in PROPS:
    me = ob.data
    me.calc_loop_triangles()
    tris += len(me.loop_triangles)
    print(f'{ob.name:10s} tris={len(me.loop_triangles):6d} dims={tuple(round(x, 3) for x in ob.dimensions)} mats={[m.name for m in me.materials]}')
print('total tris', tris)
print('lamp head (blender coords)', tuple(round(x, 3) for x in lamp_head_world), 'aim', tuple(round(x, 3) for x in (base_c + target)))

# ---------------------------------------------------------------- export
os.makedirs(OUT, exist_ok=True)
glb = os.path.join(OUT, 'desk.glb')
# Animated props (moved by the browser) get an empty parent that carries the pivot: mesh compression
# (gltf-transform, KHR_mesh_quantization) writes a dequantisation scale and offset into the mesh node's own
# transform, so the browser must animate the parent, never the mesh node.
EXPORT = list(PROPS)
for ob in (stamp_ob, pin_ob):
    name = ob.name
    ob.name = name + '_mesh'
    holder = bpy.data.objects.new(name, None)
    scene.collection.objects.link(holder)
    holder.matrix_world = ob.matrix_world.copy()
    ob.parent = holder
    ob.matrix_parent_inverse.identity()
    ob.location = (0, 0, 0)
    ob.rotation_euler = (0, 0, 0)
    EXPORT.append(holder)
bpy.context.view_layer.update()
for ob in bpy.data.objects:
    ob.select_set(ob in EXPORT)
r = bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                              export_image_format='JPEG', export_jpeg_quality=86, export_materials='EXPORT',
                              export_cameras=False, export_lights=False, export_tangents=False)
print('export', r, glb, os.path.getsize(glb))

# ---------------------------------------------------------------- optional Cycles preview of the static composition
if args.preview:
    sc = scene
    sc.render.engine = 'CYCLES'
    try:
        sc.cycles.device = 'GPU'
    except Exception:
        pass
    sc.cycles.samples = 96
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 1600, 900
    sc.view_settings.view_transform = 'AgX'
    world = bpy.data.worlds.new('W') if not sc.world else sc.world
    sc.world = world
    bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (*lin('#2a2420'), 1)
    bg.inputs['Strength'].default_value = 0.35
    # Paper stand-in so the composition can be judged.
    paper = Part('PaperPreview')
    paper.box((0.297 * 1.3, 0.42 * 1.3, 0.0015), (0, 0, 0.00075), mat('M_PaperPreview', '#f2ead9', 0.85), bevel=0.0005, segments=1)
    paper_ob = paper.finish((-0.18, -0.02, 0.0), uv=None)
    paper_ob.rotation_euler.z = math.radians(6)
    warm = bpy.data.lights.new('LampLight', 'SPOT')
    warm.energy = 60
    warm.spot_size = math.radians(85)
    warm.spot_blend = 0.6
    warm.shadow_soft_size = 0.04
    warm.color = (1.0, 0.72, 0.45)
    lo = bpy.data.objects.new('LampLight', warm)
    sc.collection.objects.link(lo)
    lo.location = lamp_head_world
    lo.rotation_euler = ((base_c + target) - lamp_head_world).to_track_quat('-Z', 'Y').to_euler()
    fill = bpy.data.lights.new('Fill', 'AREA')
    fill.energy = 120
    fill.size = 1.2
    fill.color = (0.78, 0.85, 1.0)
    fo = bpy.data.objects.new('Fill', fill)
    sc.collection.objects.link(fo)
    fo.location = (-1.2, 0.9, 1.6)
    fo.rotation_euler = (Vector((0, 0, 0)) - Vector(fo.location)).to_track_quat('-Z', 'Y').to_euler()
    cam = bpy.data.cameras.new('Cam')
    cam.lens = 35
    co = bpy.data.objects.new('Cam', cam)
    sc.collection.objects.link(co)
    co.location = (0.0, -1.05, 1.25)
    co.rotation_euler = (Vector((0.0, 0.02, 0.0)) - Vector(co.location)).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = co
    sc.render.filepath = os.path.abspath(args.preview)
    bpy.ops.render.render(write_still=True)
    print('preview', sc.render.filepath)
