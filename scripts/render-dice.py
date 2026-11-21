#!/usr/bin/env python3
"""Models the game's eight-sided die in Blender and renders it: each result as the die lies on the table, a die that has not
been rolled, and the die turning in the air.

The die is a regular octahedron with rounded edges, of glossy plastic in the game's three colours, with its numbers painted
in white (Cinzel Bold, the face of the game's headings; opposite faces add up to 9, and the 6 is underlined). It is lit by
three soft lights and stands on a plane that takes only its shadow, so every picture has the die's own shadow in it.

For each colour it writes, into the output directory:
  <colour>-<n>.png      n = 1..8: the die at rest with n on top, upright to the camera
  <colour>-ready.png    the die before it is rolled, standing on a point
  <colour>-spin-<k>.png k = 0..11: the die in the air, one twelfth of a turn apart, to be shown in a loop
scripts/prepare-dice.py turns these into the sheets the game loads.

It needs Blender's Python module, which is not a dependency of the game:
    python3 -m venv .local-data/blender && .local-data/blender/bin/pip install bpy fonttools brotli
    .local-data/blender/bin/python scripts/render-dice.py .local-data/dice/raw
The font is read from the game's own @fontsource/cinzel package.
"""
import math, os, sys
import bpy, bmesh
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, '.local-data', 'dice', 'raw'))
ONLY = sys.argv[2].split(',') if len(sys.argv) > 2 else None   # e.g. "red-5,blue-ready,green-spin-3" while trying a look
SIZE, SAMPLES, SPIN = 320, 128, 12
# The game's three dice: melee and defence, ranged, armour.
COLOURS = {'red': (0.68, 0.028, 0.035), 'blue': (0.035, 0.17, 0.78), 'green': (0.03, 0.44, 0.1)}
# The faces around the upper point, in turn; the face opposite each shows what is missing to 9.
UPPER = [1, 7, 3, 5]
BEVEL, DIGIT, TILT = 0.085, 0.72, math.radians(float(os.environ.get('DICE_TILT', '20')))

def font():
    """Cinzel Bold as a TrueType file: Blender does not read the package's WOFF2."""
    ttf = os.path.join(OUT, 'cinzel-700.ttf')
    if not os.path.exists(ttf):
        from fontTools.ttLib import TTFont
        f = TTFont(os.path.join(ROOT, 'node_modules', '@fontsource', 'cinzel', 'files', 'cinzel-latin-700-normal.woff2')); f.flavor = None; f.save(ttf)
    return bpy.data.fonts.load(ttf)

def material(name, colour, roughness, coat=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*colour, 1); b.inputs['Roughness'].default_value = roughness
    b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = 0.06
    return m

def faces():
    """The eight faces: value, middle, outward normal, and the direction a digit on it stands (toward the face's point on the axis)."""
    out = []
    for i, (sx, sy) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)]):
        for sz, value in ((1, UPPER[i]), (-1, 9 - UPPER[(i + 2) % 4])):
            # The face opposite (sx, sy, 1) is (-sx, -sy, -1): the lower face under this corner is opposite the upper face two corners on.
            n = Vector((sx, sy, sz)).normalized(); c = Vector((sx, sy, sz)) / 3
            up = (Vector((0, 0, sz)) - c); up = (up - up.dot(n) * n).normalized()
            out.append({'value': value, 'centre': c, 'normal': n, 'up': up})
    assert sorted(f['value'] for f in out) == list(range(1, 9))
    for f in out: assert next(g for g in out if (g['normal'] + f['normal']).length < 1e-6)['value'] == 9 - f['value']
    return out

def build(colour, face_font):
    """The die as one object with its digits parented to it."""
    mesh = bpy.data.meshes.new('die'); bm = bmesh.new()
    v = {p: bm.verts.new(p) for p in [(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)]}
    for sx in (1, -1):
        for sy in (1, -1):
            for sz in (1, -1):
                tri = [v[(sx, 0, 0)], v[(0, sy, 0)], v[(0, 0, sz)]]
                bm.faces.new(tri if sx * sy * sz > 0 else tri[::-1])
    bm.normal_update()
    bmesh.ops.bevel(bm, geom=bm.edges[:] + bm.verts[:], offset=BEVEL, segments=5, profile=0.5, affect='EDGES', clamp_overlap=True)
    for f in bm.faces: f.smooth = True
    bm.to_mesh(mesh); bm.free()
    die = bpy.data.objects.new('die', mesh); bpy.context.collection.objects.link(die)
    die.data.materials.append(material('plastic', colour, 0.16, coat=1.0))
    # The flat faces stay flat and the rounded edges round: the normals follow the area of the faces around each point.
    die.modifiers.new('normals', 'WEIGHTED_NORMAL').keep_sharp = False
    ink = material('ink', (0.95, 0.94, 0.9), 0.4)
    inset = 0.004                                         # the digits lie a hair above the face
    for f in faces():
        curve = bpy.data.curves.new(f"digit-{f['value']}", 'FONT'); curve.body = str(f['value']); curve.font = face_font
        curve.size = DIGIT; curve.align_x = 'CENTER'; curve.align_y = 'CENTER'; curve.extrude = 0.0
        digit = bpy.data.objects.new(curve.name, curve); bpy.context.collection.objects.link(digit); digit.data.materials.append(ink); digit['value'] = f['value']
        right = f['up'].cross(f['normal'])
        # A face is widest at its foot, so the digit stands a little below the middle.
        at = f['centre'] + f['normal'] * inset - f['up'] * 0.07
        digit.matrix_world = Matrix((right, f['up'], f['normal'])).transposed().to_4x4(); digit.matrix_world.translation = at
        digit.parent = die
        if f['value'] == 6:                                 # the mark that tells a 6 from an upside-down 9
            bar = bpy.data.meshes.new('six-mark'); bb = bmesh.new(); bmesh.ops.create_grid(bb, x_segments=1, y_segments=1, size=0.5); bb.to_mesh(bar); bb.free()
            mark = bpy.data.objects.new('six-mark', bar); bpy.context.collection.objects.link(mark); mark.data.materials.append(ink); mark['value'] = 6
            m = Matrix((right, f['up'], f['normal'])).transposed().to_4x4() @ Matrix.Diagonal((0.24, 0.036, 1, 1))
            m.translation = at - f['up'] * (DIGIT * 0.5); mark.matrix_world = m; mark.parent = die
    return die

def stage():
    """The table that takes the shadow, the lights and the camera."""
    scene = bpy.context.scene
    plane = bpy.data.meshes.new('table'); bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=20); bm.to_mesh(plane); bm.free()
    table = bpy.data.objects.new('table', plane); scene.collection.objects.link(table); table.is_shadow_catcher = True
    # The table is dark, as the game's is: the die's lower faces mirror it, and a pale table would lie on them as a haze.
    table.data.materials.append(material('felt', (0.012, 0.016, 0.013), 0.9))
    def light(name, energy, size, at, colour=(1, 1, 1), shadow=False, mirrored=True):
        data = bpy.data.lights.new(name, 'AREA'); data.energy = energy; data.size = size; data.shape = 'DISK'; data.color = colour; data.use_shadow = shadow
        obj = bpy.data.objects.new(name, data); scene.collection.objects.link(obj); obj.location = at; obj.visible_glossy = mirrored
        obj.rotation_euler = (Vector((0, 0, 0.3)) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
    # The key light stands behind the die and to its left, which in the picture is the upper left, as the game's panels are lit.
    # It is the only light that casts a shadow: the die has one shadow, to its right and toward the viewer, and the face with
    # the result, which looks up, is brighter than the face under it. (With every light casting a shadow the die stood in a
    # dark blot on all sides.)
    # It stands high, so the shadow is short, and it is wide, so the shadow is soft. The die's gloss does not mirror it: its
    # image lay across the top face beside the number, and at the size of the game it read as a stroke of the number.
    light('key', 230, 3.2, (-1.9, 1.5, 6.3), (1.0, 0.96, 0.9), shadow=True, mirrored=False)
    light('fill', 55, 5.0, (3.6, -3.4, 2.4), (0.82, 0.9, 1.0))            # from the viewer's side, for the faces that look at him
    light('side', 40, 3.0, (-4.2, -2.2, 2.0), (1.0, 0.95, 0.85))
    # A small window that the top face mirrors near its far point, above the number: the gloss that says the die is polished.
    light('sheen', 34, 1.0, (0.0, 2.75, 5.6))
    world = bpy.data.worlds.new('room'); world.use_nodes = True; scene.world = world
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.09, 0.1, 0.12, 1); world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.45
    cam = bpy.data.cameras.new('camera'); cam.type = 'ORTHO'; cam.ortho_scale = 2.85                    # room around the die for its shadow, and for the die turning in the air
    eye = bpy.data.objects.new('camera', cam); scene.collection.objects.link(eye); scene.camera = eye
    # Seen from the player's chair: from above and a little from the front.
    eye.rotation_euler = (TILT, 0, 0); eye.location = Vector((0, 0, 0.5)) + Vector((0, -math.sin(TILT), math.cos(TILT))) * 10
    scene.render.engine = 'CYCLES'; scene.cycles.device = 'CPU'; scene.cycles.samples = SAMPLES; scene.cycles.use_denoising = True
    scene.render.resolution_x = scene.render.resolution_y = SIZE; scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'; scene.render.image_settings.color_mode = 'RGBA'
    scene.view_settings.view_transform = 'Standard'; scene.view_settings.look = 'None'
    scene.render.threads_mode = 'AUTO'

def inks(die, value=None, bright=True):
    """The digit on top in bright ink and the others quieter, so that the result is the number that is read; all bright where no face is on top."""
    quiet = bpy.data.materials.get('ink-quiet') or material('ink-quiet', (0.52, 0.5, 0.47), 0.5)
    for child in die.children: child.data.materials[0] = bpy.data.materials['ink'] if bright and (value is None or child['value'] == value) else quiet

def rest(die, value):
    """Lay the die on the table with `value` on top, its digit upright to the camera."""
    f = next(f for f in faces() if f['value'] == value); right = f['up'].cross(f['normal'])
    turn = Matrix((right, f['up'], f['normal'])).to_4x4()   # the face's own axes become the table's
    die.matrix_world = turn; bpy.context.view_layer.update()
    low = min((die.matrix_world @ v.co).z for v in die.data.vertices)
    die.matrix_world = Matrix.Translation((0, 0, -low)) @ turn
    inks(die, value)

def render(name):
    if ONLY and name.split('-', 1)[1] not in [o.split('-', 1)[1] for o in ONLY if o.split('-', 1)[0] == name.split('-', 1)[0]]: return
    bpy.context.scene.render.filepath = os.path.join(OUT, f'{name}.png'); bpy.ops.render.render(write_still=True); print('rendered', name, flush=True)

os.makedirs(OUT, exist_ok=True)
for colour, rgb in COLOURS.items():
    if ONLY and not any(o.startswith(colour + '-') for o in ONLY): continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    stage(); die = build(rgb, font())
    for value in range(1, 9): rest(die, value); render(f'{colour}-{value}')
    # Not rolled yet: the die stands on a point, leaning back, with no face on top and no digit that counts.
    inks(die, bright=False)
    die.matrix_world = Matrix.Translation((0, 0, 1.02)) @ Matrix.Rotation(math.radians(-18), 4, 'X') @ Matrix.Rotation(math.radians(28), 4, 'Z'); render(f'{colour}-ready')
    # In the air: one turn about a leaning axis, in twelve steps, every digit bright.
    inks(die)
    axis = Vector((1, 0.55, 0.35)).normalized()
    for k in range(SPIN):
        die.matrix_world = Matrix.Translation((0, 0, 1.15)) @ Matrix.Rotation(2 * math.pi * k / SPIN, 4, axis) @ Matrix.Rotation(math.radians(20), 4, 'Y'); render(f'{colour}-spin-{k}')
