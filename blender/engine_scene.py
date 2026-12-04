# BriefReady engine room: the 3D scroll-scrub video for the landing page.
#
# A brass calibration engine on a gunmetal plate, set in a dark steampunk engine room
# (giant wall gears, copper pipes, furnace glow, smoke and light shafts). Everything is built
# from code; the script saves blender/engine_scrub.blend and renders.
#
#   blender -b --factory-startup --python blender/engine_scene.py -- --preview <dir>   # PNG stills, half size
#   blender -b --factory-startup --python blender/engine_scene.py -- --video <file.mp4> # 1920x1080, 60 fps, H.264 CRF 18
#
# Story beats (frames 0-120 at 60 fps), matching the landing page's scroll sections:
#   0   gears still, needle at -60 deg, platen retracted, lamps dark
#   ~30 MISSING lamp (crimson) lights
#   60  gears at 360 deg, needle at 0 deg, UNCLEAR lamp (amber) lit, platen starts sliding forward
#   120 gears at 720 deg, needle at 100 deg ("Ready"), CONFIRMED lamp (emerald) lit, platen extended
import bpy
import bmesh
import math
import os
import random
import sys
import traceback

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
HERE = os.path.dirname(os.path.abspath(__file__))
LOG = os.path.join(HERE, 'engine_scene.log')
random.seed(7)


def arg(name):
    return ARGS[ARGS.index(name) + 1] if name in ARGS else None


def lin(hexstr, a=1.0):
    """sRGB hex -> linear RGBA (Blender colour inputs are linear)."""
    h = hexstr.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (a,)


# ---------------------------------------------------------------- palette
OBSIDIAN = '#0B0B0E'
GUNMETAL = '#121217'
CASING = '#1E1E24'
GOLD = '#D4AF37'
BRONZE = '#A37E36'
COPPER = '#B87333'
ROSE_GOLD = '#C98B6B'
BLUED = '#22408F'
AMBER = '#F59E0B'
EMERALD = '#10B981'
CRIMSON = '#EF4444'
VERDIGRIS = '#3C8C7C'

FPS = 60
F0, F1, F2 = 0, 60, 120
TAU = 2 * math.pi


# ---------------------------------------------------------------- helpers
def interp(kind):
    bpy.context.preferences.edit.keyframe_new_interpolation_type = kind


def principled(mat):
    if mat.node_tree is None:
        mat.use_nodes = True
    return next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def material(name, color, metallic, roughness, emission=None, strength=0.0):
    m = bpy.data.materials.new(name)
    b = principled(m)
    b.inputs['Base Color'].default_value = lin(color)
    b.inputs['Metallic'].default_value = metallic
    b.inputs['Roughness'].default_value = roughness
    if emission:
        b.inputs['Emission Color'].default_value = lin(emission)
        b.inputs['Emission Strength'].default_value = strength
    return m


def link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob


def empty(name, loc=(0, 0, 0)):
    ob = link(bpy.data.objects.new(name, None))
    ob.location = loc
    return ob


def curve_solid(name, loops, half_thickness, bevel, mat, loc=(0, 0, 0)):
    """Extruded 2D poly outline; inner loops become holes."""
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '2D'
    cu.fill_mode = 'BOTH'
    cu.extrude = half_thickness
    cu.bevel_depth = bevel
    cu.bevel_resolution = 2
    for loop in loops:
        sp = cu.splines.new('POLY')
        sp.points.add(len(loop) - 1)
        for p, (x, y) in zip(sp.points, loop):
            p.co = (x, y, 0.0, 1.0)
        sp.use_cyclic_u = True
    cu.materials.append(mat)
    ob = link(bpy.data.objects.new(name, cu))
    ob.location = loc
    return ob


def tube(name, pts, radius, mat, cyclic=False, smooth=True):
    """Round pipe / wire along a 3D poly path."""
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = radius
    cu.bevel_resolution = 4
    cu.use_fill_caps = True
    sp = cu.splines.new('POLY')
    sp.points.add(len(pts) - 1)
    for p, co in zip(sp.points, pts):
        p.co = (*co, 1.0)
    sp.use_cyclic_u = cyclic
    sp.use_smooth = smooth
    cu.materials.append(mat)
    return link(bpy.data.objects.new(name, cu))


def box(name, dims, loc, mat, bevel=0.0):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= dims[0]
        v.co.y *= dims[1]
        v.co.z *= dims[2]
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    ob = link(bpy.data.objects.new(name, me))
    ob.location = loc
    if bevel:
        mod = ob.modifiers.new('Bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = 3
        mod.limit_method = 'ANGLE'
    return ob


def cylinder(name, radius, depth, loc, mat, segments=96, bevel=0.0, smooth=True, radius2=None):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segments, radius1=radius,
                          radius2=radius if radius2 is None else radius2, depth=depth)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    ob = link(bpy.data.objects.new(name, me))
    ob.location = loc
    if smooth:
        me.shade_smooth()
        if hasattr(me, 'set_sharp_from_angle'):
            me.set_sharp_from_angle(angle=math.radians(40))
    if bevel:
        mod = ob.modifiers.new('Bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = 3
        mod.limit_method = 'ANGLE'
    return ob


def sphere(name, radius, loc, mat, scale=(1, 1, 1)):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=24, radius=radius)
    bm.to_mesh(me)
    bm.free()
    me.shade_smooth()
    me.materials.append(mat)
    ob = link(bpy.data.objects.new(name, me))
    ob.location = loc
    ob.scale = scale
    return ob


def torus(name, major, minor, loc, mat, seg_major=128, seg_minor=16):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    rings = []
    for i in range(seg_major):
        a = TAU * i / seg_major
        ring = []
        for j in range(seg_minor):
            b = TAU * j / seg_minor
            r = major + minor * math.cos(b)
            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), minor * math.sin(b))))
        rings.append(ring)
    for i in range(seg_major):
        for j in range(seg_minor):
            a, b = rings[i], rings[(i + 1) % seg_major]
            bm.faces.new((a[j], b[j], b[(j + 1) % seg_minor], a[(j + 1) % seg_minor]))
    bm.to_mesh(me)
    bm.free()
    me.shade_smooth()
    me.materials.append(mat)
    ob = link(bpy.data.objects.new(name, me))
    ob.location = loc
    return ob


def arc(r, a0, a1, n):
    return [(r * math.cos(a0 + (a1 - a0) * k / n), r * math.sin(a0 + (a1 - a0) * k / n)) for k in range(n + 1)]


def rounded_rect(w, h, r, n=10):
    pts = []
    for cx, cy, start in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for x, y in arc(r, math.radians(start), math.radians(start + 90), n):
            pts.append((cx + x, cy + y))
    return pts


def gear_loops(teeth, module, spokes, r_in_frac, escape=False):
    """Spur gear outline (approximate involute flanks) with spoke windows, like a watch wheel.
    escape=True gives the pointed, raked teeth of an escape wheel."""
    r = module * teeth / 2
    ra, rr = r + module, r - 1.25 * module
    p = TAU / teeth
    if escape:
        profile = [(rr, -0.5), (rr, -0.05), (ra + 0.6 * module, 0.32), (ra + 0.45 * module, 0.4)]
    else:
        profile = [(rr, -0.36), (r, -0.235), (r + 0.6 * module, -0.16), (ra, -0.105),
                   (ra, 0.105), (r + 0.6 * module, 0.16), (r, 0.235), (rr, 0.36), (rr, 0.5)]
    outer = []
    for i in range(teeth):
        for rad, f in profile:
            a = i * p + f * p
            outer.append((rad * math.cos(a), rad * math.sin(a)))
    loops = [outer]
    if spokes:
        r_out = rr - 0.1 * r - 0.08
        r_in = r * r_in_frac
        spoke_w = 0.1 * r + 0.05
        for s in range(spokes):
            base = TAU * s / spokes
            span = TAU / spokes
            o0 = base + math.asin(spoke_w / 2 / r_out)
            o1 = base + span - math.asin(spoke_w / 2 / r_out)
            i0 = base + math.asin(spoke_w / 2 / r_in)
            i1 = base + span - math.asin(spoke_w / 2 / r_in)
            loops.append(arc(r_out, o0, o1, 24) + arc(r_in, i1, i0, 12))
    return loops, r


def mesh_phase(theta_a, za, zb, phi):
    """Base rotation for gear B meshing with gear A (base rotation theta_a) along direction phi."""
    pb = TAU / zb
    return phi + math.pi - pb / 2 - (za / zb) * (theta_a - phi)


def key_rot(ob, frames_values, axis=2):
    for f, v in frames_values:
        ob.rotation_euler[axis] = v
        ob.keyframe_insert('rotation_euler', index=axis, frame=f)


def key_loc(ob, frames_values, axis):
    for f, v in frames_values:
        ob.location[axis] = v
        ob.keyframe_insert('location', index=axis, frame=f)


def key_socket(socket, frames_values):
    for f, v in frames_values:
        socket.default_value = v
        socket.keyframe_insert('default_value', frame=f)


# ---------------------------------------------------------------- smoke
def smoke_material(name, color, density, scale, rise, drift=(0.0, 0.0), plume=True, glow=None, glow_strength=0.0):
    """Animated volumetric smoke: 4D noise that rises over time, shaped like a widening plume
    (plume=True) or a soft cloud bank (plume=False)."""
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    N, L = nt.nodes.new, nt.links.new
    out = N('ShaderNodeOutputMaterial')
    vol = N('ShaderNodeVolumePrincipled')
    vol.inputs['Color'].default_value = lin(color)
    vol.inputs['Anisotropy'].default_value = 0.35
    if glow:
        vol.inputs['Emission Color'].default_value = lin(glow)
    tc = N('ShaderNodeTexCoord')
    mp = N('ShaderNodeMapping')
    key_socket(mp.inputs['Location'], [(F0, (0.0, 0.0, 0.0)), (F2, (-drift[0], -drift[1], -rise))])
    noise = N('ShaderNodeTexNoise')
    noise.noise_dimensions = '4D'
    noise.inputs['Scale'].default_value = scale
    noise.inputs['Detail'].default_value = 8.0
    noise.inputs['Roughness'].default_value = 0.58
    noise.inputs['Distortion'].default_value = 0.45
    key_socket(noise.inputs['W'], [(F0, random.uniform(0, 10)), (F2, random.uniform(0, 10) + 1.4)])
    ramp = N('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.43
    ramp.color_ramp.elements[1].position = 0.78
    L(tc.outputs['Object'], mp.inputs['Vector'])
    L(mp.outputs['Vector'], noise.inputs['Vector'])
    L(noise.outputs['Fac'], ramp.inputs['Fac'])

    def maprange(src, a, b, c, d):
        n = N('ShaderNodeMapRange')
        n.clamp = True
        n.inputs['From Min'].default_value = a
        n.inputs['From Max'].default_value = b
        n.inputs['To Min'].default_value = c
        n.inputs['To Max'].default_value = d
        L(src, n.inputs['Value'])
        return n.outputs['Result']

    def math_node(op, a, b):
        n = N('ShaderNodeMath')
        n.operation = op
        for sock, v in ((n.inputs[0], a), (n.inputs[1], b)):
            if isinstance(v, (int, float)):
                sock.default_value = v
            else:
                L(v, sock)
        return n.outputs['Value']

    if plume:
        sep = N('ShaderNodeSeparateXYZ')
        L(tc.outputs['Object'], sep.inputs['Vector'])
        flat = N('ShaderNodeVectorMath')
        flat.operation = 'MULTIPLY'
        flat.inputs[1].default_value = (1.0, 1.0, 0.0)
        L(tc.outputs['Object'], flat.inputs[0])
        ln = N('ShaderNodeVectorMath')
        ln.operation = 'LENGTH'
        L(flat.outputs['Vector'], ln.inputs[0])
        h = maprange(sep.outputs['Z'], -1.0, 1.0, 0.0, 1.0)
        rmax = maprange(h, 0.0, 1.0, 0.18, 0.95)
        ratio = math_node('DIVIDE', ln.outputs['Value'], rmax)
        radial = maprange(ratio, 0.35, 1.0, 1.0, 0.0)
        top = maprange(h, 0.55, 1.0, 1.0, 0.0)
        bottom = maprange(h, 0.0, 0.06, 0.0, 1.0)
        shape = math_node('MULTIPLY', math_node('MULTIPLY', radial, top), bottom)
    else:
        grad = N('ShaderNodeTexGradient')
        grad.gradient_type = 'SPHERICAL'
        L(tc.outputs['Object'], grad.inputs['Vector'])
        shape = maprange(grad.outputs['Fac'], 0.0, 0.6, 0.0, 1.0)
    dens = math_node('MULTIPLY', math_node('MULTIPLY', ramp.outputs['Color'], shape), density)
    L(dens, vol.inputs['Density'])
    if glow:  # embers glow only where there is smoke, not across the whole box
        L(math_node('MULTIPLY', dens, glow_strength), vol.inputs['Emission Strength'])
    L(vol.outputs['Volume'], out.inputs['Volume'])
    return m


def volume_box(name, center, half, mat):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    ob = link(bpy.data.objects.new(name, me))
    ob.location = center
    ob.scale = half
    return ob


# ---------------------------------------------------------------- scene
def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = 'BriefReady Engine Room'
    interp('BEZIER')

    # Materials (spec: gears metallic 0.95 / roughness 0.22 / #D4AF37; casing 0.7 / 0.4 / #1E1E24)
    m_gold = material('Brass Gear', GOLD, 0.95, 0.22)
    m_rose = material('Rose Gold', ROSE_GOLD, 0.95, 0.24)
    m_copper = material('Copper', COPPER, 0.95, 0.28)
    m_copper_old = material('Aged Copper', '#8A4F2A', 0.9, 0.42)
    m_bronze = material('Brushed Bronze', BRONZE, 0.95, 0.32)
    m_blued = material('Heat-blued Steel', BLUED, 1.0, 0.2)
    m_case = material('Gunmetal Casing', CASING, 0.7, 0.4)
    m_face = material('Dial Face', GUNMETAL, 0.4, 0.55)
    m_chrome = material('Chrome', '#E8E8EC', 1.0, 0.07)
    m_iron = material('Engine-room Iron', '#17140F', 0.85, 0.6)
    m_wallgear = material('Wall Gear Bronze', '#6E4B22', 0.95, 0.38)
    m_verdigris = material('Verdigris', VERDIGRIS, 0.2, 0.6)
    m_needle = material('Amber Needle', AMBER, 0.6, 0.25, emission=AMBER, strength=0.6)
    m_ruby = material('Ruby Jewel', '#8A0F22', 0.0, 0.05, emission='#8A0F22', strength=0.4)
    m_zone = {
        'crimson': material('Zone Crimson', CRIMSON, 0.0, 0.4, emission=CRIMSON, strength=0.6),
        'amber': material('Zone Amber', AMBER, 0.0, 0.4, emission=AMBER, strength=0.6),
        'emerald': material('Zone Emerald', EMERALD, 0.0, 0.4, emission=EMERALD, strength=0.7),
    }
    m_glass = material('Bulb Glass', '#F3E6CF', 0.0, 0.04)
    principled(m_glass).inputs['Alpha'].default_value = 0.16
    if hasattr(m_glass, 'surface_render_method'):
        m_glass.surface_render_method = 'BLENDED'

    # ------------------------------------------------ main plate
    plate_w, plate_h, plate_c = 10.4, 6.9, (-0.4, -0.45)
    box('Main Plate', (plate_w, plate_h, 0.3), (plate_c[0], plate_c[1], -0.15), m_case, bevel=0.08)
    curve_solid('Gold Hairline', [rounded_rect(plate_w - 0.45, plate_h - 0.45, 0.35), rounded_rect(plate_w - 0.49, plate_h - 0.49, 0.33)],
                0.004, 0.0, m_bronze, (plate_c[0], plate_c[1], 0.006))
    for sx in (-1, 1):
        for sy in (-1, 1):
            x = plate_c[0] + sx * (plate_w / 2 - 0.42)
            y = plate_c[1] + sy * (plate_h / 2 - 0.42)
            cylinder('Blued Screw', 0.13, 0.08, (x, y, 0.04), m_blued, bevel=0.02)
            box('Screw Slot', (0.2, 0.03, 0.05), (x, y, 0.085), m_case).rotation_euler.z = math.radians(30 + 20 * sx * sy)

    # ------------------------------------------------ gear train (all driven by the central wheel)
    module = 0.1
    train = []  # (object, base rotation, ratio to the central wheel)

    def gear(name, teeth, center, z, mat, spokes, base, ratio, r_in=0.3, hub_r=None, hub_mat=None):
        loops, r = gear_loops(teeth, module, spokes, r_in)
        ob = curve_solid(name, loops, 0.075, 0.016, mat, (center[0], center[1], z))
        hub_r = hub_r or max(0.18, r * 0.22)
        hub = cylinder(name + ' Hub', hub_r, 0.24, (0, 0, 0), hub_mat or m_bronze, bevel=0.02)
        hub.parent = ob
        cap = cylinder(name + ' Screw', hub_r * 0.45, 0.06, (0, 0, 0.14), m_blued, bevel=0.012)
        cap.parent = ob
        slot = box(name + ' Slot', (hub_r * 0.75, 0.025, 0.04), (0, 0, 0.17), m_case)
        slot.parent = ob
        cylinder(name + ' Arbor', 0.07, z, (center[0], center[1], z / 2), m_chrome)
        cylinder(name + ' Jewel', 0.15, 0.03, (center[0], center[1], 0.015), m_ruby)
        train.append((ob, base, ratio))
        return ob, r

    z1, z2 = 0.42, 0.78
    c1 = (-1.35, 0.3)
    th1 = math.radians(30)
    _, r1 = gear('Central Spur Gear (32T)', 32, c1, z1, m_gold, 5, th1, 1.0, r_in=0.27)
    phi = math.radians(30)
    c2 = (c1[0] + (r1 + 0.8) * math.cos(phi), c1[1] + (r1 + 0.8) * math.sin(phi))
    th2 = mesh_phase(th1, 32, 16, phi)
    _, r2 = gear('Pinion Gear (16T)', 16, c2, z1, m_rose, 4, th2, -2.0, r_in=0.34)
    phi = math.radians(0)
    c3 = (c2[0] + (r2 + 1.0) * math.cos(phi), c2[1] + (r2 + 1.0) * math.sin(phi))
    th3 = mesh_phase(th2, 16, 20, phi)
    gear('Copper Wheel (20T)', 20, c3, z1, m_copper, 6, th3, 1.6, r_in=0.32)
    # 12-tooth pinion stacked on the copper wheel, driving a 24-tooth wheel on an upper level
    th4 = th3
    gear('Upper Pinion (12T)', 12, c3, z2, m_blued, 0, th4, 1.6, hub_r=0.2, hub_mat=m_gold)
    phi = math.radians(205)
    c5 = (c3[0] + 1.8 * math.cos(phi), c3[1] + 1.8 * math.sin(phi))
    th5 = mesh_phase(th4, 12, 24, phi)
    gear('Upper Brass Wheel (24T)', 24, c5, z2, m_gold, 5, th5, -0.8, r_in=0.3)

    delta = [(F0, 0.0), (F1, TAU), (F2, 2 * TAU)]  # spec: 0 -> 360 -> 720 degrees
    for ob, base, ratio in train:
        key_rot(ob, [(f, base + ratio * d) for f, d in delta])

    # ------------------------------------------------ escapement: escape wheel, pallet lever, balance wheel
    interp('LINEAR')
    esc_c = (-3.95, -0.45)
    esc_loops, _ = gear_loops(15, 0.075, 5, 0.35, escape=True)
    esc = curve_solid('Escape Wheel (15T)', esc_loops, 0.05, 0.01, m_blued, (*esc_c, 0.5))
    cylinder('Escape Arbor', 0.06, 0.5, (*esc_c, 0.25), m_chrome)
    cylinder('Escape Jewel', 0.13, 0.03, (*esc_c, 0.015), m_ruby)
    bal_c = (-4.25, 1.45)
    balance = empty('Balance Wheel', (*bal_c, 0.62))
    torus('Balance Rim', 0.82, 0.055, (0, 0, 0), m_gold).parent = balance
    for k in range(3):
        arm = box('Balance Arm', (1.6, 0.07, 0.05), (0, 0, 0), m_gold)
        arm.rotation_euler.z = k * TAU / 6
        arm.parent = balance
    for k in range(12):
        a = k * TAU / 12
        s = cylinder('Balance Screw', 0.05, 0.09, (0.9 * math.cos(a), 0.9 * math.sin(a), 0), m_blued if k % 2 else m_gold, segments=24)
        s.rotation_euler = (math.pi / 2, 0, a + math.pi / 2)
        s.parent = balance
    cylinder('Balance Staff', 0.09, 0.3, (0, 0, 0), m_ruby).parent = balance
    pts = []
    for k in range(400):
        t = k / 400 * 6.5 * TAU
        rad = 0.1 + 0.5 * k / 400
        pts.append((bal_c[0] + rad * math.cos(t), bal_c[1] + rad * math.sin(t), 0.4))
    tube('Hairspring', pts, 0.008, m_blued)
    cylinder('Balance Cock', 0.06, 0.62, (*bal_c, 0.31), m_chrome)
    lever_pivot = ((esc_c[0] + bal_c[0]) / 2 + 0.25, (esc_c[1] + bal_c[1]) / 2)
    lever = empty('Pallet Lever', (*lever_pivot, 0.56))
    lever.rotation_euler.z = math.atan2(bal_c[1] - esc_c[1], bal_c[0] - esc_c[0])
    lever_rot0 = lever.rotation_euler.z
    box('Lever Arm', (1.05, 0.06, 0.04), (0, 0, 0), m_blued, bevel=0.01).parent = lever
    box('Pallet Stone', (0.08, 0.3, 0.05), (-0.45, 0, 0), m_ruby).parent = lever
    cylinder('Lever Pivot', 0.07, 0.1, (0, 0, 0), m_gold).parent = lever
    period = 30.0  # balance beats 4 times across the scroll
    for f in range(F0, F2 + 1, 2):
        s = math.sin(TAU * f / period)
        key_rot(balance, [(f, math.radians(160) * s)])
        key_rot(lever, [(f, lever_rot0 + math.radians(11) * (1 if s > 0 else -1) * min(1, abs(s) * 3))])
    key_rot(esc, [(F0, 0.0), (F2, -math.radians(24 * 8))])

    # ------------------------------------------------ twin pistons with exhaust stack
    stack = (-5.2, -3.3)
    for i, px in enumerate((-4.55, -3.65)):
        pc = (px, -2.55)
        cylinder('Piston Housing', 0.3, 0.95, (*pc, 0.475), m_copper, bevel=0.02)
        torus('Piston Band', 0.31, 0.035, (*pc, 0.2), m_gold)
        torus('Piston Band', 0.31, 0.035, (*pc, 0.9), m_gold)
        cylinder('Piston Gland', 0.17, 0.16, (*pc, 1.0), m_bronze, bevel=0.02)
        rod = empty('Piston Rod', (*pc, 1.35))
        cylinder('Rod', 0.065, 0.9, (0, 0, 0), m_chrome).parent = rod
        box('Crosshead', (0.46, 0.18, 0.14), (0, 0, 0.45), m_gold, bevel=0.02).parent = rod
        for f in range(F0, F2 + 1, 2):
            key_loc(rod, [(f, 1.35 + 0.22 * math.sin(TAU * f / 40 + i * math.pi))], 2)
        tube('Steam Line', [(px, -2.55 - 0.28, 0.55), (px, -3.3, 0.55), (stack[0], -3.3, 0.55)], 0.06, m_copper_old)
    cylinder('Exhaust Stack', 0.2, 2.6, (*stack, 1.3), m_copper, bevel=0.02)
    for zz in (0.5, 1.4, 2.3):
        torus('Stack Band', 0.205, 0.035, (*stack, zz), m_gold)
    cylinder('Stack Crown', 0.32, 0.18, (*stack, 2.65), m_bronze, radius2=0.22, bevel=0.02)

    # copper pipe along the front and right edges, rising into a steam vent
    vent = (4.4, 2.45)
    pipe_pts = [(stack[0] + 0.22, -3.72, 0.12), (4.55, -3.72, 0.12), (4.55, vent[1], 0.12), (vent[0], vent[1], 0.12), (vent[0], vent[1], 2.0)]
    tube('Edge Pipe', pipe_pts, 0.085, m_copper)
    for co in pipe_pts[1:4]:
        sphere('Pipe Joint', 0.12, co, m_gold)
    cylinder('Vent Valve', 0.2, 0.25, (vent[0], vent[1], 2.05), m_bronze, radius2=0.14, bevel=0.02)
    wheel = torus('Valve Wheel', 0.22, 0.025, (4.55, -1.4, 0.12), m_crimson := material('Valve Red', '#8C1D18', 0.6, 0.35))
    wheel.rotation_euler.y = math.pi / 2
    wheel.location.x = 4.72

    # ------------------------------------------------ Edison bulbs
    bulbs = []
    for i, bc in enumerate(((-5.05, 2.45), (1.55, 2.55))):
        cylinder('Bulb Socket', 0.16, 0.35, (*bc, 0.175), m_bronze, bevel=0.02)
        torus('Socket Ring', 0.17, 0.03, (*bc, 0.34), m_gold)
        sphere('Bulb Glass', 0.34, (bc[0], bc[1], 0.72), m_glass, scale=(1, 1, 1.25))
        coil = []
        for k in range(120):
            t = k / 119
            a = t * 10 * TAU
            coil.append((bc[0] + 0.05 * math.cos(a) + (t - 0.5) * 0.22, bc[1] + 0.05 * math.sin(a), 0.72 + 0.04 * math.sin(t * math.pi)))
        fil_mat = material('Filament %d' % i, '#2A1A08', 0.0, 0.5, emission='#FFB347', strength=40.0)
        tube('Filament', coil, 0.012, fil_mat)
        tube('Filament Post', [(bc[0] - 0.11, bc[1], 0.4), (bc[0] - 0.11, bc[1], 0.72)], 0.008, m_bronze)
        tube('Filament Post', [(bc[0] + 0.11, bc[1], 0.4), (bc[0] + 0.11, bc[1], 0.72)], 0.008, m_bronze)
        ld = bpy.data.lights.new('Bulb Light', 'POINT')
        ld.color = (1.0, 0.62, 0.25)
        ld.shadow_soft_size = 0.05
        lob = link(bpy.data.objects.new('Bulb Light', ld))
        lob.location = (bc[0], bc[1], 0.72)
        bulbs.append((ld, fil_mat))
    for f in range(F0, F2 + 1, 4):
        for ld, fm in bulbs:
            flick = 0.85 + 0.15 * random.random()
            ld.energy = 120 * flick
            ld.keyframe_insert('energy', frame=f)
            key_socket(principled(fm).inputs['Emission Strength'], [(f, 40 * flick)])
    interp('BEZIER')

    # ------------------------------------------------ readiness dial (0 deg = 12 o'clock, positive = clockwise)
    d = (3.0, -1.15)
    R = 1.35
    cylinder('Dial Housing', R, 0.32, (d[0], d[1], 0.16), m_copper, bevel=0.03)
    torus('Dial Bezel', R, 0.065, (d[0], d[1], 0.33), m_gold)
    cylinder('Dial Face', R - 0.06, 0.02, (d[0], d[1], 0.31), m_face, smooth=False)
    for k in range(16):
        a = k * TAU / 16
        cylinder('Bezel Rivet', 0.035, 0.03, (d[0] + (R + 0.0) * math.cos(a), d[1] + R * math.sin(a), 0.395), m_blued, segments=16)

    def polar(a_deg, rad):
        a = math.radians(a_deg)
        return d[0] + rad * math.sin(a), d[1] + rad * math.cos(a)

    for a in range(-60, 101, 5):
        major = a % 20 == 0
        length, width = (0.2, 0.035) if major else (0.1, 0.016)
        x, y = polar(a, 1.08 - length / 2 + 0.05)
        t = box('Tick', (width, length, 0.012), (x, y, 0.327), m_gold if major else m_bronze)
        t.rotation_euler.z = -math.radians(a)
    for zone, a0, a1 in (('crimson', -60, -20), ('amber', -20, 60), ('emerald', 60, 100)):
        outer = arc(1.2, math.radians(90 - a0), math.radians(90 - a1), 40)
        inner = arc(1.13, math.radians(90 - a1), math.radians(90 - a0), 40)
        curve_solid('Zone ' + zone, [outer + inner], 0.004, 0.0, m_zone[zone], (d[0], d[1], 0.326))
    font_path = r'C:\Windows\Fonts\georgia.ttf'
    txt = bpy.data.curves.new('Dial Label', 'FONT')
    txt.body = 'READINESS'
    txt.align_x = 'CENTER'
    txt.size = 0.15
    txt.space_character = 1.25
    if os.path.exists(font_path):
        txt.font = bpy.data.fonts.load(font_path)
    txt.materials.append(m_gold)
    label = link(bpy.data.objects.new('Dial Label', txt))
    label.location = (d[0], d[1] - 0.55, 0.325)

    needle = curve_solid('Needle', [[(0, 1.02), (0.04, 0.0), (0.025, -0.28), (-0.025, -0.28), (-0.04, 0.0)]],
                         0.01, 0.004, m_needle, (d[0], d[1], 0.37))
    cylinder('Needle Cap', 0.1, 0.06, (d[0], d[1], 0.39), m_gold, bevel=0.015)
    key_rot(needle, [(F0, math.radians(60)), (F1, 0.0), (F2, -math.radians(100))])

    # ------------------------------------------------ chrome sliding platen with status lamps
    plat_x, plat_y0, plat_y1 = -1.1, -2.05, -2.95
    for rx in (plat_x - 1.35, plat_x + 1.35):
        rail = cylinder('Rail', 0.05, 2.0, (rx, -2.4, 0.06), m_chrome, segments=32)
        rail.rotation_euler.x = math.radians(90)
    platen = box('Chrome Sliding Platen', (3.1, 0.78, 0.14), (plat_x, plat_y0, 0.19), m_chrome, bevel=0.03)
    key_loc(platen, [(F0, plat_y0), (F1, plat_y0), (F2, plat_y1)], 1)
    box('Platen Groove', (2.7, 0.02, 0.01), (0, -0.22, 0.072), m_case).parent = platen
    for i, (hexc, on_from, on_to) in enumerate(((CRIMSON, 14, 30), (AMBER, 44, 60), (EMERALD, 96, 116))):
        lamp_mat = material('Lamp ' + hexc, '#141418', 0.0, 0.1, emission=hexc, strength=0.0)
        bz = cylinder('Lamp Bezel', 0.15, 0.05, (-0.8 + 0.8 * i, 0.08, 0.08), m_gold, bevel=0.01)
        bz.parent = platen
        lamp = cylinder('Status Lamp', 0.11, 0.05, (-0.8 + 0.8 * i, 0.08, 0.1), lamp_mat)
        lamp.parent = platen
        key_socket(principled(lamp_mat).inputs['Emission Strength'], [(F0, 0.12), (on_from, 0.12), (on_to, 2.0), (F2, 2.0)])
        glow = bpy.data.lights.new('Lamp Glow', 'POINT')
        glow.color = lin(hexc)[:3]
        glow.shadow_soft_size = 0.1
        gob = link(bpy.data.objects.new('Lamp Glow', glow))
        gob.parent = platen
        gob.location = (-0.8 + 0.8 * i, 0.08, 0.35)
        for f, v in ((F0, 0.0), (on_from, 0.0), (on_to, 25.0), (F2, 25.0)):
            glow.energy = v
            glow.keyframe_insert('energy', frame=f)

    # ------------------------------------------------ engine room background
    interp('LINEAR')
    wall_y = 7.5
    wall = box('Back Wall', (40, 0.4, 24), (0, wall_y + 0.6, 3), m_iron)
    for x in range(-18, 19, 3):
        box('Wall Rib', (0.35, 0.3, 24), (x, wall_y + 0.3, 3), m_iron, bevel=0.04)

    def wall_gear(name, teeth, m_, center, mat, base, speed, spokes=6):
        loops, r = gear_loops(teeth, m_, spokes, 0.22)
        ob = curve_solid(name, loops, 0.14, 0.03, mat, (center[0], wall_y - 0.4, center[1]))
        ob.rotation_mode = 'ZXY'
        ob.rotation_euler = (math.pi / 2, 0, base)
        hub = cylinder(name + ' Hub', r * 0.18, 0.5, (0, 0, 0), m_bronze, bevel=0.04)
        hub.parent = ob
        key_rot(ob, [(F0, base), (F2, base + speed)])
        return r

    wm = 0.24
    bg1 = (-6.0, 0.8)
    th_b1 = 0.1
    rb1 = wall_gear('Wall Gear A (44T)', 44, wm, bg1, m_wallgear, th_b1, math.radians(40))
    phi = math.radians(8)
    rb2 = wm * 22 / 2
    bg2 = (bg1[0] + (rb1 + rb2) * math.cos(phi), bg1[1] + (rb1 + rb2) * math.sin(phi))
    wall_gear('Wall Gear B (22T)', 22, wm, bg2, m_copper_old, mesh_phase(th_b1, 44, 22, phi), -math.radians(80))
    phi = math.radians(40)
    rb3 = wm * 34 / 2
    bg3 = (bg2[0] + (rb2 + rb3) * math.cos(phi), bg2[1] + (rb2 + rb3) * math.sin(phi))
    wall_gear('Wall Gear C (34T)', 34, wm, bg3, m_wallgear, mesh_phase(mesh_phase(th_b1, 44, 22, math.radians(8)), 22, 34, phi), math.radians(80 * 22 / 34))

    for x, mat in ((-10.5, m_copper_old), (-2.2, m_copper), (5.6, m_copper_old), (11.0, m_copper)):
        tube('Wall Pipe', [(x, wall_y - 1.4, -6), (x, wall_y - 1.4, 9)], 0.28, mat)
        for zz in (-1.0, 2.5, 6.0):
            torus('Pipe Flange', 0.3, 0.07, (x, wall_y - 1.4, zz), m_verdigris).rotation_euler.x = 0
    tube('Cross Pipe', [(-14, wall_y - 1.9, 5.2), (14, wall_y - 1.9, 5.2)], 0.2, m_copper_old)
    for x in (-6.5, 2.0):
        vw = torus('Wall Valve', 0.55, 0.06, (x, wall_y - 2.25, 5.2), material('Valve Crimson', '#7A1A14', 0.6, 0.4))
        vw.rotation_euler.x = math.pi / 2
        key_rot(vw, [(F0, 0.0), (F2, math.radians(90 if x < 0 else -70))], axis=1)

    # ------------------------------------------------ smoke, steam and haze
    volume_box('Vent Steam', (vent[0] - 0.3, vent[1] + 0.3, 2.1 + 2.6), (1.6, 1.6, 2.7),
               smoke_material('Steam', '#E6DED2', 20.0, 1.6, 1.6, drift=(0.35, -0.1)))
    volume_box('Stack Smoke', (stack[0] + 0.2, stack[1] + 0.2, 2.75 + 2.6), (1.4, 1.4, 2.7),
               smoke_material('Coal Smoke', '#A69A8C', 20.0, 1.4, 1.5, drift=(-0.3, 0.2)))
    volume_box('Furnace Smoke Bank', (0.0, 5.2, 1.5), (13.0, 1.6, 4.5),
               smoke_material('Smoke Bank', '#7D7066', 1.2, 1.1, 0.7, drift=(0.5, 0.0), plume=False, glow='#FF6A1A', glow_strength=0.35))
    haze = bpy.data.materials.new('Room Haze')
    if haze.node_tree is None:
        haze.use_nodes = True
    hn = haze.node_tree
    hn.nodes.clear()
    sc = hn.nodes.new('ShaderNodeVolumeScatter')
    sc.inputs['Density'].default_value = 0.002
    sc.inputs['Anisotropy'].default_value = 0.5
    sc.inputs['Color'].default_value = lin('#E8D8C0')
    ho = hn.nodes.new('ShaderNodeOutputMaterial')
    hn.links.new(sc.outputs['Volume'], ho.inputs['Volume'])
    volume_box('Room Haze', (0, 1.0, 3.0), (18, 7.0, 9.0), haze)

    # ------------------------------------------------ world
    world = bpy.data.worlds.new('Obsidian Studio')
    scene.world = world
    if world.node_tree is None:
        world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld')
    mix = nt.nodes.new('ShaderNodeMixShader')
    lp = nt.nodes.new('ShaderNodeLightPath')
    env_bg = nt.nodes.new('ShaderNodeBackground')
    flat_bg = nt.nodes.new('ShaderNodeBackground')
    flat_bg.inputs['Color'].default_value = lin(OBSIDIAN)
    env_bg.inputs['Strength'].default_value = 0.2
    hdri = os.path.join(bpy.utils.system_resource('DATAFILES', path='studiolights/world'), 'interior.exr')
    if os.path.exists(hdri):
        tex = nt.nodes.new('ShaderNodeTexEnvironment')
        tex.image = bpy.data.images.load(hdri)
        nt.links.new(tex.outputs['Color'], env_bg.inputs['Color'])
    nt.links.new(lp.outputs['Is Camera Ray'], mix.inputs['Fac'])
    nt.links.new(env_bg.outputs['Background'], mix.inputs[1])
    nt.links.new(flat_bg.outputs['Background'], mix.inputs[2])
    nt.links.new(mix.outputs['Shader'], out.inputs['Surface'])

    # ------------------------------------------------ lights
    aim = empty('Aim', (-0.3, 0.3, 0.6))

    def light(kind, name, loc, power, color, size=1.0, target=aim, rot=None):
        ld = bpy.data.lights.new(name, kind)
        ld.energy = power
        ld.color = color
        if kind == 'AREA':
            ld.size = size
        elif kind == 'SPOT':
            ld.spot_size = math.radians(size)
            ld.spot_blend = 0.6
            ld.shadow_soft_size = 0.3
        ob = link(bpy.data.objects.new(name, ld))
        ob.location = loc
        if rot is not None:
            ob.rotation_euler = rot
        elif target is not None:
            c = ob.constraints.new('TRACK_TO')
            c.target = target
            c.track_axis = 'TRACK_NEGATIVE_Z'
            c.up_axis = 'UP_Y'
        return ob

    light('AREA', 'Key (warm)', (-6.0, -4.5, 8.0), 1200, (1.0, 0.84, 0.64), 4.0)
    light('AREA', 'Rim (teal)', (6.0, 9.0, 6.5), 1800, (0.55, 0.85, 0.9), 4.0)
    light('AREA', 'Fill', (7.0, -6.0, 4.0), 140, (1.0, 0.95, 0.9), 6.0)
    light('SPOT', 'Light Shaft', (-7.5, 3.5, 13.0), 3200, (1.0, 0.86, 0.62), 28)
    furnace = light('AREA', 'Furnace Glow', (0.0, 5.0, -3.5), 900, (1.0, 0.38, 0.1), 12.0, target=None, rot=(0, 0, 0))
    furnace.data.shape = 'RECTANGLE'
    furnace.data.size_y = 2.5
    furnace.rotation_euler = (math.pi, 0, 0)  # face up
    for f in range(F0, F2 + 1, 6):
        furnace.data.energy = 900 * (0.82 + 0.18 * random.random())
        furnace.data.keyframe_insert('energy', frame=f)
    light('AREA', 'Wall Wash', (0.0, 2.0, 9.0), 220, (1.0, 0.7, 0.4), 10.0, target=None, rot=(math.radians(60), 0, 0))
    interp('BEZIER')

    # ------------------------------------------------ camera: slow push-in and drift while scrolling
    cam_d = bpy.data.cameras.new('Camera')
    cam_d.lens = 45
    cam_d.dof.use_dof = True
    cam_d.dof.focus_object = aim
    cam_d.dof.aperture_fstop = 0.9
    cam = link(bpy.data.objects.new('Camera', cam_d))
    c = cam.constraints.new('TRACK_TO')
    c.target = aim
    c.track_axis = 'TRACK_NEGATIVE_Z'
    c.up_axis = 'UP_Y'
    scene.camera = cam

    def cam_pos(dist, tilt_deg, az_deg):
        t, a = math.radians(tilt_deg), math.radians(az_deg)
        return (aim.location.x + dist * math.sin(t) * math.sin(a),
                aim.location.y - dist * math.sin(t) * math.cos(a),
                aim.location.z + dist * math.cos(t))

    for f, (dist, tilt, az) in ((F0, (19.0, 58, -7)), (F1, (17.2, 60, 0)), (F2, (15.6, 62, 6))):
        cam.location = cam_pos(dist, tilt, az)
        cam.keyframe_insert('location', frame=f)

    # ------------------------------------------------ render settings
    r = scene.render
    r.engine = 'BLENDER_EEVEE'
    r.resolution_x, r.resolution_y, r.resolution_percentage = 1920, 1080, 100
    r.fps = FPS
    scene.frame_start, scene.frame_end = F0, F2
    ee = scene.eevee
    ee.taa_render_samples = 64
    if hasattr(ee, 'use_raytracing'):
        ee.use_raytracing = True
    for attr, val in (('volumetric_tile_size', '4'), ('volumetric_samples', 96), ('volumetric_end', 60.0),
                      ('volumetric_start', 1.0), ('use_volumetric_shadows', True)):
        if hasattr(ee, attr):
            setattr(ee, attr, val)
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    r.film_transparent = False
    return scene


def render_preview(scene, out_dir, frames):
    os.makedirs(out_dir, exist_ok=True)
    r = scene.render
    r.resolution_percentage = 50
    r.image_settings.media_type = 'IMAGE'
    r.image_settings.file_format = 'PNG'
    for f in frames:
        scene.frame_set(f)
        r.filepath = os.path.join(out_dir, f'frame_{f:03d}.png')
        bpy.ops.render.render(write_still=True)
    r.resolution_percentage = 100


def render_video(scene, path):
    r = scene.render
    r.image_settings.media_type = 'VIDEO'
    r.image_settings.file_format = 'FFMPEG'
    r.image_settings.color_mode = 'RGB'
    ff = r.ffmpeg
    ff.format = 'MPEG4'
    ff.codec = 'H264'
    ff.constant_rate_factor = 'CUSTOM'
    ff.custom_constant_rate_factor = 18
    ff.ffmpeg_preset = 'BEST'
    ff.gopsize = 1  # every frame a keyframe, so scroll-scrubbing can seek to any frame instantly
    ff.use_max_b_frames = True
    ff.max_b_frames = 0
    ff.audio_codec = 'NONE'
    r.filepath = path
    bpy.ops.render.render(animation=True)


def main():
    scene = build()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'engine_scrub.blend'))
    if arg('--preview'):
        frames = [int(x) for x in (arg('--frames') or '0,30,60,90,120').split(',')]
        render_preview(scene, arg('--preview'), frames)
    if arg('--video'):
        render_video(scene, arg('--video'))


try:
    main()
    with open(LOG, 'w') as fh:
        fh.write('OK\n')
except Exception:
    with open(LOG, 'w') as fh:
        fh.write(traceback.format_exc())
    raise
