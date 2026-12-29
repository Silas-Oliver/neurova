"""A knit sleeve on the hand. Renders one pose to a transparent PNG.
blender -b --factory-startup -t 2 --python-exit-code 1 --python look.py -- OUT.png POSE [key=value ...]
POSE: open | relaxed | half | fist | a number 1-51 (pose; bend share = (n-1)/50). Keys: spp=64 scale=2 mode=full|clay crop=x0,y0,x1,y1 bg=1
Everything is derived from the hand mesh and its joints; there are no hand-placed coordinates."""
import sys, os, math, time, json
A = sys.argv[sys.argv.index('--')+1:]; OUT, POSE = A[0], A[1]
K = dict(a.split('=', 1) for a in A[2:])
import bpy, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import handlib as H
from mathutils import Vector as V
T0 = time.time()
def log(*a): print('[%.1fs]' % (time.time()-T0), *a, flush=True)

# ---------------------------------------------------------------- small helpers
def ss(a, b, x):
    t = np.clip((x-a)/(b-a), 0, 1); return t*t*(3-2*t)
def nrm(a): return a/(np.linalg.norm(a, axis=-1, keepdims=True)+1e-12)
def arr(v): return np.array(v, float)
def coords(me):
    a = np.empty(len(me.vertices)*3, np.float32); me.vertices.foreach_get('co', a); return a.reshape(-1, 3).astype(float)
def attr(me, n):
    a = np.empty(len(me.vertices), np.float32); me.attributes[n].data.foreach_get('value', a); return a.astype(float)
def tri_of(me):
    me.calc_loop_triangles(); t = np.empty(len(me.loop_triangles)*3, np.int32); me.loop_triangles.foreach_get('vertices', t); return t.reshape(-1, 3)
def edges_of(me):
    e = np.empty(len(me.edges)*2, np.int32); me.edges.foreach_get('vertices', e); return e.reshape(-1, 2)
def vnormals(P, T):
    a, b, c = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]; f = np.cross(b-a, c-a); n = np.zeros_like(P)
    for k in range(3):
        for j in range(3): n[:, j] += np.bincount(T[:, k], f[:, j], len(P))
    return nrm(n)
class Lap:
    def __init__(s, E, n): s.E = E; s.n = n; s.d = np.maximum(np.bincount(E.ravel(), minlength=n), 1)
    def __call__(s, X):
        i, j = s.E[:, 0], s.E[:, 1]
        if X.ndim == 1: return (np.bincount(i, X[j], s.n)+np.bincount(j, X[i], s.n))/s.d
        return np.stack([s(X[:, k]) for k in range(X.shape[1])], 1)
def mesh_obj(name, P, T, attrs, mat):
    me = bpy.data.meshes.new(name); me.vertices.add(len(P)); me.vertices.foreach_set('co', P.astype(np.float32).ravel())
    me.loops.add(len(T)*3); me.loops.foreach_set('vertex_index', T.astype(np.int32).ravel())
    me.polygons.add(len(T)); me.polygons.foreach_set('loop_start', np.arange(0, len(T)*3, 3, dtype=np.int32))
    me.polygons.foreach_set('use_smooth', np.ones(len(T), bool)); me.update(calc_edges=True)
    me.normals_split_custom_set_from_vertices(vnormals(P, T).tolist())     # by face area, so hair-thin faces at a hem cannot turn the light
    for n, a in attrs.items():
        if a.ndim == 1: me.attributes.new(n, 'FLOAT', 'POINT').data.foreach_set('value', a.astype(np.float32))
        else: me.attributes.new(n, 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', a.astype(np.float32).ravel())
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); me.materials.append(mat); return ob

# ---------------------------------------------------------------- the hand, rest and posed, finely subdivided
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene
ob, ao, I = H.build(); J = {k: (arr(a), arr(b)) for k, (a, b) in I['J'].items()}
FRAME = int({'open': 1, 'relaxed': 12, 'half': 26, 'fist': 51}.get(POSE, 0) or float(POSE))
PD = H.frame_pose(FRAME)
for m in ob.modifiers:
    if m.type == 'SUBSURF': m.show_viewport = False
NAMES = [g.name for g in ob.vertex_groups]; n0 = len(ob.data.vertices)
W0 = np.zeros((n0, len(NAMES)))
for v in ob.data.vertices:
    for g in v.groups: W0[v.index, g.group] = g.weight
W0 /= np.maximum(W0.sum(1, keepdims=True), 1e-9)
# nail plates: cage points found once from the mesh; valid because the vertex order never changes
NAIL = {int(a): b for a, b in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'nails.json'))).items()}
N0 = np.zeros(n0); N0[sum(NAIL.values(), [])] = 1
DIV = max(0, int(round(math.log(n0/1842, 4))))                           # how often the shape's mesh is already divided (1842 points: 0, 7339: 1); the old points come first, then edge and face points
if DIV:
    ed_ = edges_of(ob.data); old = np.arange(n0) < 1842
    for _ in range(2):                                                 # a new point belongs to a nail if all its known neighbours do
        s_, c_ = np.zeros(n0), np.zeros(n0)
        for a_, b_ in ((0, 1), (1, 0)): f_ = old[ed_[:, b_]]; np.add.at(s_, ed_[f_, a_], N0[ed_[f_, b_]]); np.add.at(c_, ed_[f_, a_], 1)
        new_ = ~old & (c_ > 0); N0[new_] = (s_[new_]/c_[new_] > .99); old = old | new_
log('points', n0, 'divided', DIV, 'nail points', int(N0.sum()))
def fine(co, level):
    """Subdivide the hand's cage at the given positions; the vertex order is the same for every pose."""
    me = ob.data.copy()
    if me.shape_keys: q = bpy.data.objects.new('q', me); q.shape_key_clear(); bpy.data.objects.remove(q)
    me.vertices.foreach_set('co', np.asarray(co, np.float32).ravel())
    for i, n in enumerate(NAMES): me.attributes.new('w_'+n, 'FLOAT', 'POINT').data.foreach_set('value', W0[:, i].astype(np.float32))
    me.attributes.new('nail0', 'FLOAT', 'POINT').data.foreach_set('value', N0.astype(np.float32))
    o = bpy.data.objects.new('tmp', me); S.collection.objects.link(o); m = o.modifiers.new('s', 'SUBSURF'); m.levels = level; m.render_levels = level
    dg = bpy.context.evaluated_depsgraph_get(); r = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    bpy.data.objects.remove(o); return r
LV = int(K.get('level', 3))-DIV
rest_me = fine(coords(ob.data), LV)
H.set_frame(ob, ao, I, FRAME) if hasattr(H, 'set_frame') else H.pose(ao, I, **PD); bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get(); ev = ob.evaluated_get(dg).to_mesh(); C1 = coords(ev); assert len(C1) == n0, 'hand must keep its vertex order'
pose_me = fine(C1, LV)
for o in (ob, ao): o.hide_render = True
R, Sk = coords(rest_me), coords(pose_me); T, E = tri_of(rest_me), edges_of(rest_me); n = len(R); L = Lap(E, n)
W = {nm: attr(rest_me, 'w_'+nm) for nm in NAMES}; Nr, Ns = vnormals(R, T), vnormals(Sk, T); log('verts', n)

# ---------------------------------------------------------------- where every point sits on the hand (rest pose, mm)
class Digit: pass
D = []
for d in range(1, 6):
    q = Digit(); q.d = d; q.J = [J[f'finger{d}-{s}.L'][0] for s in (1, 2, 3)]
    q.w = sum(W[f'finger{d}-{s}.L'] for s in ((2, 3) if d == 1 else (1, 2, 3)))
    q.wd = W[f'finger{d}-3.L']; q.wm = W[f'finger{d}-2.L']; q.w1 = W[f'finger{d}-1.L']
    seg = 2; s, y = (arr(a) for a in I['rest'][f'finger{d}-{seg}.L']); q.s, q.y = s, y; q.p = np.cross(s, y)   # side (to little finger), along, palmar
    r = R-q.J[1]; q.a = r@y                                            # mm past the middle knuckle (thumb: past its first)
    q.L = np.linalg.norm(q.J[2]-q.J[1])
    s3, y3 = (arr(a) for a in I['rest'][f'finger{d}-3.L']); q.y3 = y3; q.s3 = s3; q.p3 = np.cross(s3, y3); q.a3 = (R-q.J[2])@y3
    m = q.w > .5; q.tip = q.a3[m].max()
    # section centre from the mesh itself, so that angles are taken round the finger's middle
    b = m & (np.abs(q.a-.5*q.L) < 4); c = R[b].mean(0); c = c-y*((c-q.J[1])@y); q.c = c
    ang = np.arctan2((R-c)@q.p, (R-c)@q.s); q.lat = np.cos(ang); q.pal = np.sin(ang); q.ang = ang; q.r = np.linalg.norm((R-c)-np.outer((R-c)@y, y), axis=1)
    b = m & (np.abs(q.a3-.55*q.tip) < 3); c = R[b].mean(0); q.c3 = c
    q.ang3 = np.arctan2((R-c)@q.p3, (R-c)@q.s3); q.hw3 = np.abs((R[b]-c)@q.s3).max()
    D.append(q)
W_all = np.stack([q.w for q in D]); dom = W_all.argmax(0)
CURL = [math.radians(PD['fingers'][k][1])/math.radians(100) for k in range(4)]; CURL = [min(1, max(0, c)) for c in CURL]
fist = float(ss(.35, 1, np.mean(CURL))); curlm = float(np.mean(CURL))
log('digit lengths', [(round(q.L, 1), round(q.tip, 1)) for q in D], 'curl', CURL)

def rigid(A, B):
    """best rigid move from A to B: b = M a + o"""
    a, b = A.mean(0), B.mean(0); U, _, Vt = np.linalg.svd((A-a).T@(B-b)); d_ = np.sign(np.linalg.det(Vt.T@U.T)); M = Vt.T@np.diag([1, 1, d_])@U.T; return M, b-M@a
VIEW = nrm(arr([-.12, .07, .99]))
for q in D:                                                             # pitch of the end segment: -90 = pad to the viewer, 0 = tip towards the viewer (end-on), 90 = nail to the viewer, 180 = tip away
    m = (dom == q.d-1) & (q.w > .4) & (q.a3 > .35*q.tip); M, o = rigid(R[m], Sk[m]); q.pitch = float(np.degrees(np.arctan2((M@-q.p3)@VIEW, (M@q.y3)@VIEW)))
pitch = float(np.mean([q.pitch for q in D[1:]])); EV = float(K['ev']) if 'ev' in K else float(ss(-24, -2, pitch)*(1-ss(24, 84, pitch)))   # share of the even light: greatest when the tips are seen end-on
log('pitch', [round(q.pitch) for q in D], 'even light', round(EV, 2))
q = D[0]; m = (dom == 0) & (q.w > .4); seg_ = [m & (q.a3 > .35*q.tip), m & (q.a > .25*q.L) & (q.a < .7*q.L)]; Mt, Mp = (rigid(R[a], Sk[a])[0] for a in seg_)
bend_ = lambda A, B: float(np.degrees(np.arccos(np.clip((np.trace(A.T@B)-1)/2, -1, 1)))); wr_ = (W_all.max(0) < .05) & (np.abs(R[:, 1]) < 15); Mw = rigid(R[wr_], Sk[wr_])[0]
u_ = Mp.T@Mt@q.y3; BEND = float(np.degrees(np.arctan2(u_@q.p3, u_@q.y3))); TIP = BEND/72; THB = float(ss(.12, 1., (max(BEND, 0)+.6*bend_(Mp, Mw))/110)); log('thumb end joint', round(BEND), 'whole thumb against the wrist', round(bend_(Mp, Mw)), 'share', round(THB, 2)); TIP = min(1, max(0, TIP))
# hems: signed mm along the finger from the hem, positive on the cloth side
HF = {2: .48, 3: .515, 4: .505, 5: .58}; AMT = {2: .8, 3: 1.0, 4: 1.1, 5: 1.0}
dhem = np.full(n, 60.)
for q in D:
    if q.d == 1:
        h = q.L-4.0-TIP*(1.5*(-q.pal)+2.0*q.lat); m = q.w > .3
    else:
        c = float(ss(.1, 1, CURL[q.d-2])); cb = float(ss(.55, 1.05, CURL[q.d-2])); u = q.L/24
        h = HF[q.d]*q.L-AMT[q.d]*u*(cb*5.5*(.5-.5*q.pal)-c*3.8*q.lat); m = (dom == q.d-1) & (q.w > .5)
    dhem = np.where(m, np.minimum(dhem, h-q.a), dhem)
cloth = ss(-3., 1., dhem)

# limb sections for the palm, wrist and forearm
wrist = J['wrist.L'][0]; ymcp5 = J['finger5-1.L'][0][1]
body = (W_all.max(0) < .35)
yb = np.arange(R[:, 1].min(), ymcp5+30, 4.0); xc, zc, xl, xr, hz = [], [], [], [], []
for y in yb:
    b = np.abs(R[:, 1]-y) < 4; b &= (D[0].w < .3); x = R[b]
    xl.append(x[:, 0].min()); xr.append(x[:, 0].max()); xc.append((x[:, 0].min()+x[:, 0].max())/2); zc.append((x[:, 2].min()+x[:, 2].max())/2); hz.append((x[:, 2].max()-x[:, 2].min())/2)
sm = lambda a: np.convolve(np.pad(a, 2, 'edge'), np.ones(5)/5, 'valid')
xc, zc, xl, xr, hz = map(sm, (xc, zc, xl, xr, hz)); yi = R[:, 1]
Xc, Zc, Xl, Xr, Hz = (np.interp(yi, yb, a) for a in (xc, zc, xl, xr, hz)); HW = (Xr-Xl)/2
phi = np.arctan2((R[:, 2]-Zc)/Hz, (R[:, 0]-Xc)/HW)                              # 0 = little-finger side, 90 = palm

# seams: distance in mm to each seam line, on the rest pose
def poly_dist(P2, pts):
    tg = np.array([nrm(b-a) for a, b in zip(pts[:-1], pts[1:])]); vt = nrm(np.vstack([tg[:1], tg[:-1]+tg[1:], tg[-1:]])); i_ = -1   # tangents at the corners, so the side is never in doubt there
    best = np.full(len(P2), 1e9); sg = np.zeros(len(P2)); tt = np.zeros(len(P2)); acc = 0
    for a, b in zip(pts[:-1], pts[1:]):
        i_ += 1; e = b-a; l = np.linalg.norm(e); t = np.clip((P2-a)@e/l/l, 0, 1); q = P2-(a+t[:, None]*e); d = np.linalg.norm(q, axis=1)
        k = d < best; best[k] = d[k]; es = vt[i_]+t[:, None]*(vt[i_+1]-vt[i_]); sg[k] = np.sign(es[k, 0]*q[k, 1]-es[k, 1]*q[k, 0]); tt[k] = acc+t[k]*l; acc += l
    return best, sg, tt
def spline(pts, m=16):
    p = [2*pts[0]-pts[1]]+list(pts)+[2*pts[-1]-pts[-2]]; o = []
    for i in range(1, len(p)-2):
        for t in np.linspace(0, 1, m, endpoint=False):
            a, b, c, d = p[i-1], p[i], p[i+1], p[i+2]; o.append(.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
    return np.array(o+[p[-2]])
# lowest point of the web between thumb and index finger = where the two regions meet, seen from the palm
b = (D[0].w > .12) & (D[0].w < .5) & (Nr[:, 1] > .55) & (R[:, 1] < J['finger2-1.L'][0][1]+12)
web = R[b].mean(0) if b.any() else (D[0].J[1]+J['finger2-1.L'][0])/2
ix = lambda y, f: np.array([np.interp(y, yb, xl)+f*(np.interp(y, yb, xr)-np.interp(y, yb, xl)), y])
yk = J['finger2-1.L'][0][1]; wx, wy = web[0], web[1]
q1 = D[0]; r1 = np.median(q1.r[(q1.w > .8) & (np.abs(q1.a-.6*q1.L) < 6)]); FT = math.radians(20)      # leaves the hem on the web side of the thumb
tp = [(q1.c+q1.y*t+r1*(math.cos(FT)*q1.s+math.sin(FT)*q1.p))[:2] for t in (q1.L+14, q1.L-4, .62*q1.L)]
pa_ = ix(wy*.60, .40); dv = pa_-tp[-1]; tp.append(tp[-1]+.5*dv+2.2*np.array([-abs(dv[1]), -abs(dv[0])])/np.linalg.norm(dv))      # keep a little below the web
arc = spline(tp+[pa_, ix(wy*.27, .365), ix(wy*.02, -.12)], 24)
def on_surface(d, P2, pts):
    """turn distances seen from the front into distances along the slanting surface"""
    e = .3; gx = (poly_dist(P2+[e, 0], pts)[0]-d)/e; gy = (poly_dist(P2+[0, e], pts)[0]-d)/e; g = nrm(np.stack([gx, gy, np.zeros(n)], 1)); return d/np.sqrt(np.clip(1-(g*Nr).sum(1)**2, .09, 1))
sd_arc, side_arc, t_arc = poly_dist(R[:, :2], arc); sd_arc = on_surface(sd_arc, R[:, :2], arc)
fade_f = ss(.35, .75, W_all[1:].max(0)); sd_arc = sd_arc+60*fade_f+40*ss(-.1, -.4, Nr[:, 2])
thumbside = ss(-1.5, 1.5, -side_arc*sd_arc)
if thumbside[D[0].w > .9].mean() < .5: thumbside = 1-thumbside; side_arc = -side_arc
log('web', web, 'thumb panel', thumbside.mean())
q5 = D[4]; rad5 = np.median(q5.r[(q5.w > .9) & (np.abs(q5.a) < 5)]); FA = math.radians(24)
fp = [q5.c+q5.y*t+rad5*(math.cos(FA)*q5.s+math.sin(FA)*q5.p) for t in (-.45*np.linalg.norm(q5.J[1]-q5.J[0]), 0, 12, 24)]
ys_ = np.linspace(-125, ymcp5-22, 18); xs_ = np.array([ix(y, .945-.07*float(ss(18, -14, y)))[0] for y in ys_])
for _ in range(3): xs_[1:-1] = .25*xs_[:-2]+.5*xs_[1:-1]+.25*xs_[2:]
edge = spline([np.array(a) for a in zip(xs_, ys_)]+[p[:2] for p in fp], 8)
ds_, sg_, _ = poly_dist(R[:, :2], edge); sg_ = np.where(sg_ == 0, 1, sg_); ds_ = on_surface(ds_, R[:, :2], edge); sd_side = ds_+40*ss(-.05, -.4, Nr[:, 2])+60*ss(.5, .9, W_all[1:4].max(0))
log('seam', edge.round(1)[::8].tolist(), 'xr', np.stack([yb,xl,xr],1)[:16].round(1).tolist()); sd_f = np.full(n, 60.); sg_f = np.ones(n)
for q in D[1:]:
    for a in ((FA, np.pi-FA) if q.d < 5 else (np.pi-FA,)):
        da = (q.ang-a+np.pi) % (2*np.pi)-np.pi; dd = np.abs(da)*q.r; k = (dom == q.d-1) & (q.w > .4) & (q.a > -.86*np.linalg.norm(q.J[1]-q.J[0]))
        dd = dd+20*ss(.8, .4, q.w); k &= dd < sd_f; sd_f = np.where(k, dd, sd_f); sg_f = np.where(k, np.sign(da), sg_f)
seam_main = np.minimum(sd_arc, 60)*np.where(side_arc == 0, 1, side_arc); seam_side = np.where(sd_side < sd_f, sd_side*sg_, sd_f*sg_f)

# knit coordinates: u across the wales, v along them (mm, rest pose, so they never swim)
PER = float(K.get('rib', 1.7))
th = np.linspace(-np.pi, np.pi, 721)                                    # arc length round an oval section, zero at the palm's centre line
def arc_u(ph, a, b):
    out = np.zeros(len(ph)); m = 24; t = (np.arange(m)+.5)/m; d = ph-np.pi/2; d = (d+np.pi) % (2*np.pi)-np.pi
    for q in t: x = np.pi/2+d*q; out += np.sqrt((a*np.sin(x))**2+(b*np.cos(x))**2)
    return -out*d/m
panel0 = -side_arc*sd_arc; panel0 = panel0 if panel0[D[0].w > .9].mean() > 0 else -panel0
tx = np.clip((R[:, 0]-Xc)/HW, -1, 1); U0 = Xc+arc_u(np.where(R[:, 2] > Zc, 1, -1)*np.arccos(tx), HW, Hz); U1 = U0.copy(); Vp = yi.copy(); sel = np.ones(n); U0p = U0.copy(); fing = []
for q in D:
    rr = 2*max(2, round(np.pi*(9.0 if q.d < 5 else 7.6)/PER))*PER/(2*np.pi); j0 = q.J[0] if q.d > 1 else q.J[1]; base_ = j0[0]-(j0-q.c)@q.s; vv = (R-j0)@q.y+j0[1]
    ca = math.radians(24 if q.d > 1 else -90); wr = lambda cut: rr*(np.pi/2-(cut+(q.ang-cut) % (2*np.pi)))          # measured round the finger from its palm side, with the join at angle `cut`
    uA, uB = base_+wr(ca), base_+wr(ca-np.pi); far_ = 1-np.cos(q.ang-ca)-.6                              # near the first join the second version is used
    if q.d == 1:
        m = (thumbside > .5) & (q.pal > .35) & (Nr[:, 2] > 0); bc = np.arange(-46, 8, 3.); ok = [(m & (np.abs(q.a-b) < 3)).sum() > 8 for b in bc]
        rb = np.array([np.median(q.r[m & (np.abs(q.a-b) < 3)]) if o else np.nan for b, o in zip(bc, ok)]); g_ = ~np.isnan(rb); r0 = rr
        ra = np.polyval(np.polyfit(bc[g_], rb[g_], 3), np.clip(q.a, bc[g_].min(), 6)); ra = r0+(np.clip(ra, r0, 30)-r0)*ss(4, -10, q.a); log('thumb panel radius', rb.round(1), r0.__round__(1))
        UA, UB, VT, selT = base_+(uA-base_)*ra/r0, base_+(uB-base_)*ra/r0, vv, np.where(ra > r0+.3, 1., far_)
        if int(K.get('mfield', 1)):                                         # over the mound: ribs run on along the thumb and its metacarpal at one even pitch (least squares on the surface)
            aw = np.abs((q.ang-np.pi/2+np.pi) % (2*np.pi)-np.pi); zone = (q.a < 6) & (panel0 > -8) & (aw < 2.5) & (dhem > 0); fixd = zone & (q.a > 1)
            mc = nrm(q.J[1]-q.J[0])
            t_ = ss(2, -22, q.a)[:, None]; ax_ = nrm(q.y*(1-t_)+mc*t_); g_ = np.cross(ax_, Nr); g_ = nrm(g_)
            ids = np.where(zone)[0]; mp_ = np.full(n, -1); mp_[ids] = np.arange(len(ids)); e_ = E[zone[E].all(1)]; i_, j_ = mp_[e_].T; dv_ = ((g_[e_[:, 0]]+g_[e_[:, 1]])/2*(R[e_[:, 1]]-R[e_[:, 0]])).sum(1)
            sgn = np.sign(((UA[e_[:, 1]]-UA[e_[:, 0]])*dv_)[fixd[e_].all(1)].sum()); dv_ = dv_*sgn; fr = ~fixd[ids]; x_ = UA[ids].copy(); nz = len(ids)
            def AtA(z): d = z[j_]-z[i_]; return (np.bincount(j_, d, nz)-np.bincount(i_, d, nz))*fr
            r_ = (np.bincount(j_, dv_, nz)-np.bincount(i_, dv_, nz))*fr-AtA(x_); p_ = r_.copy(); rr_ = r_@r_
            for it in range(1500):
                Ap = AtA(p_); al = rr_/(p_@Ap+1e-30); x_ += al*p_; r_ -= al*Ap; rn = r_@r_
                if rn < 1e-7*nz: break
                p_ = r_+rn/rr_*p_; rr_ = rn
            keep_a = ss(2.5, 2.1, aw[ids]); UA = UA.copy(); UA[ids] = UA[ids]*(1-keep_a)+x_*keep_a; log('mound ribs', nz, 'steps', it, 'sign', sgn, 'axis', mc.round(2), q.y.round(2))
        continue
    m = dom == q.d-1; w = ss(.35, .85, q.w)*m
    for _ in range(int(K.get('fan', 120))): w = .4*w+.6*L(w)                                                            # the change from palm to finger is spread over about 15 mm
    us = np.where(far_ > 0, uA, uB); fing.append((w, np.where(m, uA, us), np.where(m, uB, us), vv)); sel = np.where(m & (q.w > .1), far_, sel)
tot = np.maximum(sum(f[0] for f in fing), 1)
for w, uA, uB, vv in fing: w = w/tot; U0 = U0+w*(uA-U0p); U1 = U1+w*(uB-U0p); Vp = Vp+w*(vv-yi)
panel = -side_arc*sd_arc; panel = panel if panel[D[0].w > .9].mean() > 0 else -panel; panel = np.clip(panel, -30, 30)+45*ss(.55, .85, D[0].w)                            # > 0: cloth of the thumb panel

# ---------------------------------------------------------------- pull the cloth tight over the posed hand
GAP = .14
Sb = Sk.copy(); under = ss(1.5, 8, dhem)[:, None]                        # compression: small bumps and creases under the cloth are pressed flat, the form stays
bony = np.zeros(n)
for q in D: bony = np.maximum(bony, np.where(dom == q.d-1, ss(.0, .5, -q.pal)*ss(.2, .6, np.maximum(q.w, q.w1*(q.d == 1)))*(ss(-16, -8, q.a) if q.d == 1 else np.exp(-(q.a/9)**2)), 0))
q = D[0]; ball = np.maximum(ss(.25, .7, np.maximum(q.w, q.w1))*(q.a > -60), 0)*(dhem > 3); bony = np.maximum(bony, .85*ball*(1-ss(.1, .35, W_all[1:].max(0))))
for _ in range(8): bony = .5*bony+.5*L(bony)
under = under*(1-float(K.get('bony', .85))*bony[:, None]); wb_ = np.sort(W_all[1:], 0)[-2]; wb_ = ss(.04, .22, wb_)*(dhem > 12); log('web points', int((wb_ > .5).sum()))
for _ in range(6): wb_ = .5*wb_+.5*L(wb_)
wb_ = wb_[:, None]
for it in range(int(K.get('web', 60))): Sb += wb_*.5*(L(Sb)-Sb)                       # the cloth spans the web between two fingers in a round bow, not a corner
for it in range(int(K.get('press', 160))):
    Sb += under*.5*(L(Sb)-Sb); Sb -= under*.515*(L(Sb)-Sb)
kn = np.zeros(n)                                                       # the flexion crease of the middle knuckle, palm side: bridged by the cloth
for q in D[1:]: kn = np.maximum(kn, np.where(dom == q.d-1, np.exp(-((q.a+1)/7)**2)*ss(-.1, .5, q.pal)*ss(.5, .9, q.w), 0))
kn = (kn*ss(1, 5, dhem))[:, None]
for it in range(140): Sb += kn*.5*(L(Sb)-Sb)
Sh, Ns0 = Sk, Ns; Sk = Sb; Ns = vnormals(Sk, T)
P = Sk+Ns*GAP*cloth[:, None]; k = cloth[:, None]
for it in range(int(K.get('relax', 70))):
    P = P+k*.55*(L(P)-P); dd = ((P-Sk)*Ns).sum(1); lo = GAP*cloth; P += Ns*np.maximum(lo-dd, 0)[:, None]
lift = ((P-Sk)*Ns).sum(1); log('bridge mm p50/p95/max', np.percentile(lift, [50, 95, 100]).round(2))
# stretch of the cloth against the open rest hand
i, j = E.T; l0 = np.linalg.norm(R[i]-R[j], axis=1); l1 = np.linalg.norm(P[i]-P[j], axis=1); st = np.clip(l1/np.maximum(l0, 1e-6)-1, -.5, 1)
x = (np.bincount(i, st, n)+np.bincount(j, st, n))/L.d
for _ in range(25): x = .5*x+.5*L(x)
stretch = ss(.03, .22, x); squeeze = ss(.04, .3, -x)

# folds: strokes laid on the rest pose, placed from the joints and widths
def stroke(a, b, sag, half, h, C=None, up=None):
    a, b = arr(a), arr(b); ln = np.linalg.norm(b-a); t = (b-a)/ln; nn = arr([-t[1], t[0]]); q = (R[:, :2] if C is None else C)-a; kk = q@t/ln; kc = np.clip(kk, 0, 1)
    d = q@nn-sag*4*kc*(1-kc); e = ss(-.05, .3, kk)*(1-ss(.55, 1.05, kk)); hf = half*(1+.35*kc)
    return h*e*(np.exp(-(d/hf)**2)-.5*np.exp(-((d-1.9*hf)/hf)**2)-.25*np.exp(-((d+1.9*hf)/hf)**2))*(ss(.0, .35, Nr[:, 2]) if up is None else up)
F = np.zeros(n); op = 1-fist
c_ = curlm; bump_ = lambda x, m, w: math.exp(-((x-m)/w)**2); up_ = lambda a, b: float(ss(a, b, c_))
for y0, y1, f0, f1, sg, hf, hh in (                                     # wrist diagonals: height and place drift slowly with the closing hand
    (-10-7.0*c_, 5-12.0*c_, .00, .84-.26*c_, -3+1.5*c_, 1.75, .62-.42*up_(.10, .95)),
    (-1, 9, .16, .52, -1.2, 1.5, .34*(1-up_(.05, .55))),
    (-15.5-1.5*c_, -8-1.5*c_, .02, .34+.22*c_, -1.6, 1.4, .16+.12*bump_(c_, .60, .22)-.10*up_(.7, 1)),
    (-24+2*c_, -19+1.5*c_, 1.02, .50-.12*c_, 1.4, 1.6, .40-.16*up_(.1, .5)-.14*up_(.5, 1)),
    (-33, -29, .10, .62, -1.8, 1.9, .10+.36*bump_(c_, .38, .22)),
    (-43, -38, .98, .55, 1.4, 2.0, .20-.12*up_(.2, .8)),
    (-59, -56, .04, .46, -1.6, 2.1, .18+.05*c_)):
    F += stroke(ix(y0, f0), ix(y1, f1), sg, hf, float(K.get('wf', 1.75))*hh)
for y0, f1, sg, hf, hh, on_ in ((-25, .74, -3, 1.8, .95, .30), (-29.5, .40, -2, 1.4, .42, .45), (-40, .34, -2, 1.7, .26, .40), (-50, .56, -3, 1.9, .50, .35), (-54.5, .28, -2, 1.5, .26, .5), (-71, .6, -3, 2.2, .40, .30)):
    F += stroke(ix(y0, -.08), ix(y0-3, f1), sg, hf, 1.45*hh*up_(on_, 1.02))
q1 = D[0]; rt = np.median(q1.r[(q1.w > .8) & (np.abs(q1.a-.4*q1.L) < 6)]); TC = np.stack([rt*(np.pi/2-q1.ang), q1.a], 1); on = ss(.5, .8, thumbside)*ss(.15, .5, q1.w)*ss(-2.9, -2.4, -np.abs(np.pi/2-q1.ang))
for xh, xw, aw, hh, hf in ((-9.5, -1, .02, .40, 1.25), (-5, 3.5, -.10, .55, 1.3), (-.5, 6.5, .06, .36, 1.1), (3.6, 9.5, -.06, .50, 1.2), (7.6, 12.5, .12, .34, 1.1), (-14.5, -7, -.05, .55*THB, 1.8), (-19.5, -11, .08, .68*THB, 1.9), (-24, -17, -.02, .5*THB, 1.8)):   # fine pulls from the thumb's hem to the web
    F += stroke((xh, q1.L-5), (xw, aw*q1.L), 1.2, hf, hh*(.3+float(K.get('tf', 1.7))*THB), TC, on)
log('thumb folds mm', F[thumbside > .5].max().round(2), 'stretch there', stretch[(thumbside > .5) & (F > .3)].mean().round(2) if ((thumbside > .5) & (F > .3)).any() else None)
F *= (1-.8*stretch*(1-.6*THB*on))*ss(2, 7, dhem)
# squeezed cloth: a soft tuck where a joint folds
Np = vnormals(P, T)
TH, HB, PR = .58, 2.7, .28                                              # cloth, hem band, how proud the hem stands (mm)
band = 1-ss(HB-.35, HB+.35, dhem); groove = np.exp(-((dhem-HB)/.45)**2)
rise = lambda s, w, a: a*np.exp(-(s/w)**2)
off = TH+PR*band-.08*groove+F+rise(seam_main, 1.6, .30)+rise(seam_side, 1.3, .12)
fh = float(ss(.72, 1., curlm)); off = off*(1-.42*fh*(1-ss(3, 14, dhem))); log('curl', round(float(curlm), 2), 'fist share', round(fh, 2)); O = P+Np*(off*cloth)[:, None]

# ---------------------------------------------------------------- cut the garment cleanly along the hem line
def clip(T, h, X):
    """Keep h>0. X: arrays per vertex, interpolated on cut edges. Returns the triangles, arrays, and the cut edges."""
    pos = h > 0; c = pos[T].sum(1); keep = [T[c == 3]]; new = {}; lst = []; cut = []; nn = len(h)
    def mid(a, b):
        k = (a, b) if a < b else (b, a)
        if k not in new: new[k] = nn+len(lst); lst.append((k[0], k[1], h[k[0]]/(h[k[0]]-h[k[1]])))
        return new[k]
    out = []
    for t in T[(c == 1) | (c == 2)]:
        t = list(map(int, t)); f = [pos[x] for x in t]
        o = f.index(True) if sum(f) == 1 else f.index(False); a, b, d = t[o], t[(o+1) % 3], t[(o+2) % 3]; p, q = mid(a, b), mid(d, a)
        if sum(f) == 1: out.append((a, p, q)); cut.append((p, q))
        else: out += [(p, b, d), (p, d, q)]; cut.append((q, p))
    lst = np.array(lst); ia, ib, t = lst[:, 0].astype(int), lst[:, 1].astype(int), lst[:, 2]
    X = [np.concatenate([x, (x[ia].T*(1-t)+x[ib].T*t).T]) for x in X]; return np.vstack(keep+[np.array(out)]), X, np.array(cut)
palmy = ss(.30, .04, W_all[1:].max(0))
for _ in range(20): palmy = .5*palmy+.5*L(palmy)                                      # palm, thumb and wrist cloth: takes the contact shadow of the fingertips; between the fingers the pocket shading is enough
names = ['knit_u', 'knit_v', 'dhem', 'seam_main', 'seam_side', 'stretch', 'panel', 'fold', 'rest', 'near_main', 'near_side', 'u1', 'sel', 'ut0', 'ut1', 'vt', 'selt', 'psel', 'palmy', 'web', 'knuckle']
m_ = (W['finger1-1.L'] > .5) & (W['finger1-1.L'] == np.max([W[k_] for k_ in W], axis=0)); MCP = bend_(Mp, rigid(R[m_], Sk[m_])[0]) if m_.sum() > 20 else 0.; knuckle = np.zeros(n)
for q in D: knuckle = np.maximum(knuckle, (ss(8, 38, MCP) if q.d == 1 else ss(.35, .95, CURL[q.d-2]))*np.exp(-((q.a-.5)/(6.5 if q.d > 1 else 8.))**2)*ss(-.1, .55, -q.pal)*ss(.25, .7, np.maximum(q.w, q.w1*(q.d == 1))))
log('thumb knuckle joint', round(MCP), 'taut cloth points', int((knuckle > .5).sum()))
Sk, Ns = Sh, Ns0; X = [O, P, Np, Sk]+[U0, Vp, dhem, seam_main, seam_side, stretch, thumbside, F, R, ss(3, 1.6, np.abs(seam_main)), ss(3, 1.6, np.abs(seam_side)), U1, sel, UA, UB, VT, selT, panel, palmy, wb_[:, 0], knuckle]
G, X, cut = clip(T, dhem, X); Oc, Pc, Nc, Sc = X[:4]; at = X[4:]
# rounded rim: rows of points that roll over the edge and tuck under it
rim = np.unique(cut); idx = {int(v): k for k, v in enumerate(rim)}; tan = np.zeros((len(rim), 3)); cnt = 0
for a, b in cut:
    e = Oc[b]-Oc[a]; o = np.cross(nrm(e), nrm(Nc[a]+Nc[b])); tan[idx[int(a)]] += o; tan[idx[int(b)]] += o
tan = nrm(tan); tref = np.zeros(3)
tt = (TH+PR)*(1-.42*fh); rows = []; ST = 6; rad = .40*(1-.35*fh)
# outward = away from the cloth
inner = np.zeros((len(rim), 3)); 
nb = np.full(len(rim), 0)
tri_c = {}
for t in G[np.isin(G, rim).any(1)]:
    cc = Pc[t].mean(0)
    for v in t:
        if int(v) in idx: inner[idx[int(v)]] += cc-Pc[v]; nb[idx[int(v)]] += 1
flip = np.sign(-(tan*inner).sum(1)); tan *= np.where(flip == 0, 1, flip)[:, None]
ea = np.array([[idx[int(a)], idx[int(b)]] for a, b in cut]); ea = ea[ea[:, 0] != ea[:, 1]]; nr_ = Nc[rim].copy()
for _ in range(6):                                                      # neighbours along the rim agree on the way out, so no sliver of the edge turns over
    for A in (tan, nr_):
        o = A*.6; np.add.at(o, ea[:, 0], A[ea[:, 1]]); np.add.at(o, ea[:, 1], A[ea[:, 0]]); A[:] = nrm(o)
tan = nrm(tan-nr_*(tan*nr_).sum(1)[:, None])
base = len(Oc); allP = [Oc]; allA = [at]; tris = [G]; prev = rim
for r in range(1, ST+1):
    th = math.pi*r/ST*.62; ctr = Oc[rim]-nr_*tt/2
    Q = ctr+nr_*(tt/2*math.cos(th))+tan*(rad*math.sin(th)); Q -= nr_*(max(0, r-ST+1)*.6)
    allP.append(Q); allA.append([a[rim] for a in at]); cur = np.arange(len(rim))+base; base += len(rim)
    g = {int(v): k for k, v in enumerate(rim)}; pa = np.array([prev[g[int(a)]] for a in cut[:, 0]]); pb = np.array([prev[g[int(b)]] for b in cut[:, 1]])
    ca = np.array([cur[g[int(a)]] for a in cut[:, 0]]); cb = np.array([cur[g[int(b)]] for b in cut[:, 1]])
    tris += [np.stack([pa, ca, cb], 1), np.stack([pa, cb, pb], 1)]; prev = cur
GP = np.vstack(allP); GA = {nm: np.concatenate([a[i] for a in allA]) for i, nm in enumerate(names)}; GT = np.vstack(tris)
used = np.zeros(len(GP), bool); used[GT.ravel()] = True; rem = np.cumsum(used)-1; GT = rem[GT]; GP = GP[used]; GA = {a: b[used] for a, b in GA.items()}
log('garment', len(GP), 'rim', len(rim))

# ---------------------------------------------------------------- skin: pressed under the hem, fuller just past it
past = -dhem; bul = (.20+.22*fist)*np.exp(-((past-2.4)/1.9)**2)+.38*fh*ss(.2, 2, past)*np.exp(-np.maximum(past, 0)/6.5)-.40*ss(1.4, -1.0, past)-1.2*ss(-6, -10, past); bul *= (dhem < 40)
bul = np.where(dhem >= 40, -1.2, bul); SkP = Sk+Ns*bul[:, None]
q = D[0]; so_ = float(ss(.15, .75, TIP))
if so_ > 0:
    fw = (so_*ss(.3, .6, q.w)*(dom == 0)*ss(-13, -7, q.a3)*ss(13, 6, q.a3)*ss(-.35, .25, (R-q.c3)@q.p3/q.hw3))[:, None]; A = SkP.copy(); ns_ = vnormals(SkP, T)
    for it in range(int(K.get('fill', 260))): A += fw*.5*(L(A)-A)
    d_ = ((A-SkP)*ns_).sum(1); SkP = SkP+(np.maximum(d_, 0)[:, None]*ns_)*.9; in_ = np.minimum(1, 2.5*fw)*ss(-5., -1.5, dhem)[:, None]; SkP = SkP*(1-in_)+(P-Np*(.22-.35*ss(0, -1.5, dhem)[:, None]))*in_      # under the hem the skin lies against the cloth, so no pocket opens
    S0_ = SkP.copy(); pin = np.minimum(1, 1.5*fw)*ss(-.2, -1.6, dhem)[:, None]   # filled from outside; then the bare part alone is evened out, hung from the skin held under the hem
    for it in range(int(K.get('lipn', 24))): SkP += pin*.5*(L(SkP)-SkP)
    mv_ = SkP-S0_; l_ = np.linalg.norm(mv_, axis=1, keepdims=True); SkP = S0_+mv_*np.minimum(1, float(K.get('lipmax', 2.))/np.maximum(l_, 1e-6))
    log('soft fold inside the thumb joint, filled mm', d_.max().round(2))
def digitmix(f, base=0.):
    o = np.full(n, base)
    for q in D: k = (dom == q.d-1) & (q.w > .4); o[k] = f(q)[k]
    return o
NW = {1: 13.0, 2: 9.8, 3: 10.2, 4: 9.6, 5: 7.8}; NL = {1: 14.0, 2: 11.4, 3: 12.0, 4: 11.4, 5: 9.2}    # nail width (S4: index 9 to 10.6, thumb 12 to 13.6) and length (about half the end segment), mm
nail0 = attr(rest_me, 'nail0')
def biharmonic(P, reg):
    """replace the points of a patch by the smoothest surface that runs on from its surroundings"""
    ring = np.zeros(n, bool); ring[E[reg[E].any(1)].ravel()] = True; ring2 = np.zeros(n, bool); ring2[E[ring[E].any(1)].ravel()] = True
    ids = np.where(ring2)[0]; m = np.full(n, -1); m[ids] = np.arange(len(ids)); e = m[E[ring2[E].all(1)]]; M_ = np.zeros((len(ids),)*2)
    M_[e[:, 0], e[:, 1]] = 1; M_[e[:, 1], e[:, 0]] = 1; M_ = M_/np.maximum(M_.sum(1, keepdims=True), 1)-np.eye(len(ids)); r1 = ring[ids]; B = M_[r1]; f = reg[ids]
    P = P.copy(); Bf = B[:, f]; P[ids[f]] = np.linalg.solve(Bf.T@Bf+1e-9*np.eye(f.sum()), -Bf.T@(B[:, ~f]@P[ids[~f]])); return P
FORM = None
if hasattr(H, 'final') and int(K.get('form', 1)):
    q = D[0]; m = (dom == 0) & (q.w > .4); S1 = coords(fine(H.opened(), LV)); a = m & (q.a3 > .35*q.tip); M_, o_ = rigid(R[a], S1[a]); FORM = (S1-o_)@M_; k_ = (ss(-5, -2.5, q.a3)*m)[:, None]
    log('thumb form of the open pose against rest, mm mean/max', np.linalg.norm(FORM-R, axis=1)[a].mean().round(2), np.linalg.norm(FORM-R, axis=1)[a].max().round(2))
    # where the crease crosses the palm side: the deepest dent of the pad line near the joint
    b = (dom == 0) & (q.w > .3) & (np.abs((FORM-q.c3)@q.s3) < 2.) & ((FORM-q.c3)@q.p3 > 0); t_ = ((FORM-q.J[2])@q.y3)[b]; z_ = ((FORM-q.c3)@q.p3)[b]; g_ = np.arange(-12, 24, .75); pf = np.array([z_[np.abs(t_-x_) < .8].max() if (np.abs(t_-x_) < .8).any() else np.nan for x_ in g_])
    dent = np.array([np.nanmean(pf[[i-6, i+6]])-pf[i] if 6 <= i < len(g_)-6 else np.nan for i in range(len(g_))]); near__ = np.abs(g_-1) < 6; i_ = np.nanargmax(np.where(near__, dent, np.nan)); CREASE = float(g_[i_]) if dent[i_] > .25 else -.9; log('pad line', dict(zip(g_[::2].tolist(), pf[::2].round(1).tolist())), 'crease at', round(CREASE, 1), 'depth', round(float(dent[i_]), 2))
else: CREASE = -.9
Rs = R.copy() if FORM is None else R*(1-k_)+FORM*k_                                                         # rest positions smoothed the same way, so nail outlines stay true
for q in D:
    m = (dom == q.d-1) & (q.w > .4); pl = np.where((nail0 > .9) & m)[0]; C = R[pl].mean(0); nn = nrm(Nr[pl].mean(0)); ax = nrm(q.y3-nn*(q.y3@nn)); bx = np.cross(ax, nn); t_ = (R[pl]-C)@ax
    if q.d == 1 and int(K.get('plane', 1)):                                # the thumb: a plane laid along the last bone and square to it, not the slanting mean of the mesh's nail loops
        se = [R[m & (np.abs(q.a3-f*q.tip) < 1.5)] for f in (.25, .62)]; ce = [(a.max(0)+a.min(0))/2 for a in se]; ax = nrm(ce[1]-ce[0]); log('thumb axis from sections, against bone', np.degrees(np.arccos(ax@q.y3)).round(1))
        ax = nrm(ax+q.y3); nn = nrm(nn-ax*(nn@ax)); bx = np.cross(ax, nn); t_ = (R[pl]-C)@ax
    sc_ = min(1.0, q.hw3*2*.70/NW[q.d]); w, l = NW[q.d]*sc_/2, NL[q.d]*sc_/2; w2 = float(K.get('nw', .66))*q.hw3*(q.d > 1); w, l = (w2, max(l, float(K.get('ratio', 1.12))*w2)) if w2 else (w, l); mid = np.median((R[pl]-C)@bx); tc = t_.max()-(1.5 if q.d == 1 else .35)-l+(float(K.get('pos', 1.2)) if q.d > 1 else 0); 
    if q.d == 1 and int(K.get('plane', 1)):
        w, l = 12.8/2, float(K.get('tlen', 14.2))/2; q.top = ((R-C)@ax)[m & (np.abs((R-C)@bx-mid) < 2)].max(); tc = q.top-float(K.get('tin', 1.6))-l; log('thumb: tip at', q.top.round(1), 'nail loops', t_.min().round(1), t_.max().round(1), 'nail', round(tc-l, 1), round(tc+l, 1), 'normal at the free edge', (Nr@nn)[m & (np.abs((R-C)@bx-mid) < 1.5) & (np.abs((R-C)@ax-tc-l) < 1) & (Nr@nn > 0)].mean().round(2))
    q.nail = (C, nn, ax, bx, w, l, mid, tc)
    x, t = (R-C)@bx-mid, (R-C)@ax-tc; reg = m & (Nr@nn > .0) & (np.abs(x) < w+1.8) & (t < l+(float(K.get('reach', .4)) if q.d > 1 else .4)) & (t > -l-3.6) & (dhem < -1.5); both = biharmonic(np.hstack([SkP, Rs]), reg); SkP, Rs = both[:, :3], both[:, 3:]
    log('nail', q.d, 'joint', round(2*q.hw3, 1), 'w x l', round(2*w, 1), round(2*l, 1), 'end segment', round(q.tip, 1))
# take the base mesh's own coarse nail relief and hard fingertip corners away; proper nails are built below
back = digitmix(lambda q: ss(-.1, -.5, np.sin(q.ang3)))
tipw = digitmix(lambda q: (1-back)*ss(.3, .75, q.a3/q.tip)+back*ss(-.05, .3, q.a3/q.tip))[:, None]
near = tipw[:, 0] > 0; near[E[near[E].any(1)].ravel()] = True; ii = np.where(near)[0]; mp = np.full(n, -1); mp[ii] = np.arange(len(ii))
Lt = Lap(mp[E[near[E].all(1)]], len(ii)); Q = SkP[ii].copy(); tw = tipw[ii]
for it in range(int(K.get('tips', 320))): Q += tw*.5*(Lt(Q)-Q); Q -= tw*.505*(Lt(Q)-Q)
SkP[ii] = Q

# ---------------------------------------------------------------- the nails: real plates
# proportions: F = breadth of the finger at the nail, seen from its back. width / F, visible length / width, bare fingertip beyond the free edge / F
NW = {1: .71, 2: .80, 3: .81, 4: .78, 5: .83}; NLEN = {1: float(K.get('nlen', .87)), 2: .88, 3: .85, 4: 1.03, 5: 1.00}; BARE = {1: float(K.get('bare', .15)), 2: .20, 3: .23, 4: .25, 5: .30}
NAILR = {1: .48, 2: .46, 3: .455, 4: .43, 5: .40}                        # radius across / breadth of the end joint (Jung et al. 2015, 300 adults)
RW = {1: .74, 2: .70, 3: .67, 4: .64, 5: .62}                            # and never flatter than this / nail width (same study: .74 .70 .67 .63 .60)
UB = {1: (.56, 2.35)}; UF = {1: (.80, 2.1)}                               # depth / half width and squareness of the base (others: a full U) and of the free edge (others: a gentle arc)
def rim(q, x):
    a = np.clip(np.abs(x)/q.nw, 0, .985); return q.tf-q.hf*(1-np.sqrt(1-a**q.ef)), q.tb+q.hb*(1-np.sqrt(1-a**q.eb))
def outline(q, x):
    """free edge and cuticle line at x (mm from the nail's middle), along the finger"""
    return rim(q, x)
def off_rim(q, x, t):
    """signed mm from the plate's outline (outside +), and from its free edge alone"""
    b = np.maximum(np.abs(x)/q.nw, 1e-3)
    def e(g, h, ex): f = b**ex+g*g; return (np.sqrt(f)-1)*2*np.sqrt(f)/np.maximum(np.hypot(ex*b**(ex-1)/q.nw, 2*g/h), .25/q.nw)
    ds = np.abs(x)-q.nw; tm, th = q.tb+q.hb, q.tf-q.hf; fr = e(np.maximum(t-th, 0)/q.hf, q.hf, q.ef); ba = e(np.maximum(tm-t, 0)/q.hb, q.hb, q.eb)
    return np.where(t > th, fr, np.where(t < tm, ba, ds)), np.where(t > th, fr, -9.)
def plate_z(q, x, t):
    """height of the plate's upper face: an arc across, a slow bow along"""
    a = np.clip(np.abs(x)/q.nr, 0, .97); return np.polyval(q.crown, t)-q.nr*(1-np.sqrt(1-a*a))
for q in D:
    m = (dom == q.d-1) & (q.w > .4) & (q.a3 > -2.5); r_ = m & (q.a3 > .35*q.tip); q.M, q.o = rigid(Rs[r_], SkP[r_])
    ce = []
    for f in (.30, .62): b = m & (np.abs(q.a3-f*q.tip) < 1.5); a = (Rs if q.d == 1 else R)[b]; ce.append(q.c3+q.s3*(((a-q.c3)@q.s3).max()+((a-q.c3)@q.s3).min())/2+q.y3*((a-q.c3)@q.y3).mean()+q.p3*(((a-q.c3)@q.p3).max()+((a-q.c3)@q.p3).min())/2)
    ax = ce[1]-ce[0]; lat_ = np.degrees(np.arctan2(ax@q.s3, ax@q.y3)); ax = nrm(nrm(ax-q.p3*(ax@q.p3))+q.y3); nn = nrm(-q.p3+ax*(q.p3@ax)); bx = np.cross(ax, nn); C = ce[1]
    if q.d == 1 and FORM is not None:                                    # the thumbnail lies on the hollow side: its plane follows the skin there, along and across
        for _ in range(3):
            x, t, z = (Rs-C)@bx, (Rs-C)@ax, (Rs-C)@nn; tm_ = t[m].max(); b = m & (z > 0) & (np.abs(x) < 5) & (t > tm_-15) & (t < tm_-4); cf = np.linalg.lstsq(np.stack([x[b], t[b], x[b]**2, np.ones(b.sum())], 1), z[b], rcond=None)[0]
            kx, kt = np.clip(cf[:2], -.36, .36); nn = nrm(nn-kx*bx-kt*ax); ax = nrm(ax-nn*(ax@nn)); bx = np.cross(ax, nn)
        log('thumbnail plane: along', np.degrees(np.arcsin(np.clip(-(ax@q.p3), -1, 1))).round(1), 'across', np.degrees(np.arctan2(nn@q.s3, -nn@q.p3)).round(1), 'degrees off the bone')
    X = Rs-C; x, t, z = X@bx, X@ax, X@nn
    # an evenly rounded fingertip: the coarse mesh leaves a small flat with corners on top. Each point past t0 goes to a dome fitted to the finger's own section there
    h_ = 8.5 if q.d == 1 else 6.5; t0 = t[m].max()-h_; b = m & (np.abs(t-t0) < 1.1); xc, zc = (x[b].max()+x[b].min())/2, (z[b].max()+z[b].min())/2; an = np.arctan2(z-zc, x-xc); rr = np.hypot(x-xc, z-zc)
    bas = lambda a: np.stack([f(j*a) for j in range(4) for f in (np.cos, np.sin)], 1)
    cf = np.linalg.lstsq(bas(an[b]), rr[b], rcond=None)[0]; e = m & (t > t0); u_, v_ = rr[e]/(bas(an[e])@cf), (t[e]-t0)/h_; best = min(np.arange(1.7, 2.16, .05), key=lambda n_: np.std((u_**n_+v_**n_)**(1/n_))); rho = (u_**best+v_**best)**(1/best); rho = rho/np.average(rho, weights=v_)
    sh = (1/rho-1)*(.15 if q.d == 1 and FORM is not None else float(K.get('dome', .85)))*ss(0, .45, v_); mvl = np.stack([(x[e]-xc)*sh, (t[e]-t0)*sh, (z[e]-zc)*sh], 1); l_ = np.linalg.norm(mvl, axis=1, keepdims=True); mvl *= np.minimum(1, 1.6/np.maximum(l_, 1e-6)); log('dome', q.d, 'squareness', round(float(best), 2), 'moved mm mean/max', l_.mean().round(2), l_.max().round(2))
    w3 = mvl[:, :1]*bx+mvl[:, 1:2]*ax+mvl[:, 2:]*nn; Rs[e] += w3; SkP[e] += w3@q.M.T; X = Rs-C; x, t, z = X@bx, X@ax, X@nn; b = m & (np.abs(q.a3) < 1.2); q.dip = np.ptp((R[b]-q.c3)@q.s3)
    tip = t[m].max(); q.F = q.dip
    for _ in range(4): b = m & (np.abs(t-(tip-BARE[q.d]*q.F-.5*NLEN[q.d]*NW[q.d]*q.F)) < 1.2); q.F = np.ptp(x[b])
    q.nw = NW[q.d]*q.F/2; q.tf = tip-BARE[q.d]*q.F-.13; q.tb = q.tf-NLEN[q.d]*2*q.nw+.35; q.ttip = tip; (hb, q.eb), (hf, q.ef) = UB.get(q.d, (.86, 2.15)), UF.get(q.d, (.76, 2.)); q.hb, q.hf = hb*q.nw, hf*q.nw
    b = m & (Nr@nn > .0) & (np.abs(t-(q.tb+q.tf)/2) < 2.5); top_ = z[b & (np.abs(x) < 1.5)].mean(); e = b & (np.abs(np.abs(x)-.93*q.nw) < .9); dz = top_-z[e].mean(); xe = np.abs(x[e]).mean(); fit = (xe**2+dz**2)/(2*dz)
    q.nr = float(np.clip(fit, min(max(NAILR[q.d]*q.dip, 1.08*q.nw), RW[q.d]*2*q.nw), RW[q.d]*2*q.nw)); log('finger', q.d, 'F', q.F.round(1), 'end joint', q.dip.round(1), 'tip beyond joint', round(q.tip, 1), 'cuticle beyond joint', round(q.tip-(tip-q.tb), 1), 'round of the finger here', round(float(fit), 1), 'used', round(q.nr, 1), 'study', round(NAILR[q.d]*q.dip, 1))
    b = m & (Nr@nn > .2) & (np.abs(x) < 1.6) & (t > q.tb-.5) & (t < q.tf-1.); bow = -1/(2*38.); q.crown = np.r_[bow, np.polyfit(t[b], z[b]-bow*t[b]**2, 1)]; q.crown[2] -= float(K.get('sink', .30))
    if q.d == 1 and FORM is not None:
        b = m & (Nr@nn > .15) & (np.abs(x) < q.nw+1.5) & (t > q.tb-2.5) & (t < q.tf+.5); M0, o0 = q.M, q.o; q.M, q.o = rigid(Rs[b], SkP[b]); c_ = C+ax*(q.tb+q.tf)/2+nn*np.polyval(q.crown, (q.tb+q.tf)/2)
        log('thumbnail seat: points', int(b.sum()), 'turned', round(float(np.degrees(np.arccos(np.clip((np.trace(M0.T@q.M)-1)/2, -1, 1)))), 1), 'degrees, moved mm', np.linalg.norm((M0@c_+o0)-(q.M@c_+q.o)).round(2), 'misfit', np.linalg.norm(Rs[b]@q.M.T+q.o-SkP[b], axis=1).mean().round(2),
            '| length/width', round((q.tf-q.tb)/(2*q.nw), 3), 'cuticle and free edge along the segment', [round(float(((C+ax*a_-q.J[2])@q.y3)/q.tip), 3) for a_ in (q.tb, q.tf)], 'tip away from the viewer', round(float(-(q.M@ax)@VIEW), 2))
    q.NF = (C, nn, ax, bx); top = m & (Nr@nn > .0); e = top & (np.abs(t-(q.tf-.3)) < .9)
    q.zfe = np.polyfit(np.minimum(np.abs(x[e]), q.nw)**2, z[e], 1)
    q.face = float((q.M@nn)@VIEW); log('nail', q.d, 'joint', q.dip.round(1), 'width', round(2*q.nw, 1), 'cuticle to tip', round(tip-q.tb, 1), 'radius', round(q.nr, 1), 'crown slope', np.degrees(np.arctan(q.crown[1]+2*bow*(q.tb+q.tf)/2)).round(1), 'axis off bone', lat_.round(1), 'skin over plate at the sides', [round(float(np.median((z-plate_z(q, x, t))[top & (np.abs(np.abs(x)-q.nw) < .6) & (np.abs(t-u) < 1)])), 2) for u in (q.tb+5, q.tf-4)], 'at the free edge', round(float((z-plate_z(q, x, t))[e & (np.abs(x) < 2)].mean()), 2), 'facing', round(q.face, 2))

if K.get('probe'):                                                        # how the posed thumb end differs from its rest form, in the nail's own axes
    q = D[0]; C, nn, ax, bx = q.NF; m = (dom == 0) & (q.w > .4) & (q.a3 > 0); A = (Rs-C)[m]; B = ((SkP-q.o)@q.M-C)[m]; tr = Rs[m]
    for nm, X_ in (('rest', A), ('posed', B)):
        x, t, z = X_@bx, X_@ax, X_@nn; print('PROBE', nm, 'tip', t.max().round(2), 'joint', ((q.J[2]-C)@ax).round(1), 'plate tb tf', round(q.tb, 2), round(q.tf, 2), 'w', round(2*q.nw, 2))
        for c in np.arange(-14, 12, 2.): b = np.abs(t-c) < .9; bb = b & (np.abs(x) < 1.5) & (z > 0); print('PROBE  t', c, 'x', x[b].min().round(1), x[b].max().round(1), 'z', z[b].min().round(1), z[bb].mean().round(2) if bb.any() else None, 'plate', plate_z(q, np.zeros(1), np.array([c]))[0].round(2))
    raise SystemExit
# the bare skin again, much finer: about one point every 0.12 mm
SUB = int(K.get('sub', 2)); did = np.full(n, 0.); 
for q in D: did[(dom == q.d-1) & (q.w > .4)] = q.d
pv = np.empty(len(rest_me.polygons)*4, np.int32); rest_me.polygons.foreach_get('vertices', pv); pv = pv.reshape(-1, 4); pv = pv[(dhem[pv] < 7).all(1) & (did[pv] > 0).all(1)]
us = np.unique(pv); mp = np.full(n, -1); mp[us] = np.arange(len(us)); me = bpy.data.meshes.new('fine'); me.from_pydata(SkP[us].tolist(), [], mp[pv].tolist())
for nm, a in dict(rx=Rs[us, 0], ry=Rs[us, 1], rz=Rs[us, 2], did=did[us], dhem=dhem[us]).items(): me.attributes.new(nm, 'FLOAT', 'POINT').data.foreach_set('value', a.astype(np.float32))
o = bpy.data.objects.new('fine', me); S.collection.objects.link(o); m = o.modifiers.new('s', 'SUBSURF'); m.levels = m.render_levels = SUB
dg = bpy.context.evaluated_depsgraph_get(); fm = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg); bpy.data.objects.remove(o)
P0 = coords(fm); Tf = tri_of(fm); nf = len(P0); Rf = np.stack([attr(fm, k) for k in ('rx', 'ry', 'rz')], 1); idf = np.rint(attr(fm, 'did')).astype(int); dhf = attr(fm, 'dhem')
Nf = vnormals(P0, Tf); NRf = vnormals(Rf, Tf); log('fine skin', nf); NX = np.zeros((nf, 4)); NX[:, 3] = 9; LF = Lap(edges_of(fm), nf)
for q in ([D[int(K['back'])-1]] if 'back' in K else D):
    C, nn, ax, bx = q.NF; k = np.where((idf == q.d) & ((Rf-q.J[2])@q.y3 > -3))[0]; X = (P0[k]-q.o)@q.M-C; x, t, z = X@bx, X@ax, X@nn; up = ss(-.15, .12, (Nf[k]@q.M)@nn); w = q.nw
    tf, tb = outline(q, x); zp = plate_z(q, x, t); d, df = off_rim(q, x, t); side = d; th = q.tf-q.hf
    e_ = ss(-1.4, -.1, df)*ss(th-.8, th+.6*q.hf, t); low = .16*e_                                                                     # under the free edge the skin sits just below the plate
    ring = (np.abs(d) < .22) & (up > .05); rg = np.where(ring)[0][::max(1, ring.sum()//500)]; B = np.stack([x, t, z], 1); gap = (zp-low-z)[rg]; pad = (up < .3) & (z < zp-1.2); ids = np.where((d > -.3) & (d < 9) & (up > 0) | (df > -.3) | pad & (t > q.tf-8))[0]
    log('border', q.d, ring.sum(), 'nail points', int((d < 0).sum()), 'z off', np.round(np.median((zp-z)[d < 0]) if (d < 0).any() else 0, 2))
    dl = np.zeros(len(k)); near_ = np.full(len(k), 99.)
    for a in np.array_split(ids, max(1, len(ids)//4000)): D2 = ((B[a][:, None]-B[rg][None])**2).sum(2); w_ = 1/(D2+.5)**2; dl[a] = (w_*gap).sum(1)/w_.sum(1); near_[a] = np.sqrt(D2.min(1))      # how far the skin misses the plate at the nearest stretch of border
    reach = 1.5+2.6*e_+(1-e_)*np.where(dl > 0, .8, 1.3*np.clip(-dl-.3, 0, 1.5)); fade_ = np.exp(-(near_/reach)**2)
    wall = ((float(K.get('wall', 1.35))*(.12+.42*ss(q.tf+.3, q.tf-9., t))) if q.d == 1 else (.40+.20*ss(q.tf-.5, q.tf-5.5, t)*ss(q.tb-1, q.tb+4, t))*(1-e_))*np.exp(-np.maximum(side, 0)/(2.4 if q.d == 1 else 1.7))*(1-np.exp(-np.maximum(side, 0)/.30))
    if q.d == 1: wall *= 1-ss(-1.6, .2, df)*ss(.35, .9, 1-np.abs(x)/q.nw)            # none across the middle of the free edge
    ot = (d > 0) | pad; znew = np.where(ot, z+dl*fade_+wall*ss(0, .5, up)*(d > 0), zp-low-np.minimum(np.maximum(-d, 0)*1.6, .34)); f_ = np.where(ot, 1., up)
    mv = np.zeros(nf); mv[k] = (znew-z)*f_; ho = np.zeros(nf); ho[k] = np.where(pad, 1., ss(.12, .7, d)*(np.abs(d) < 9))                         # the push is evened out over the mesh, except right at the border, so the folds have no pleats
    for _ in range(220): mv += ho*.6*(LF(mv)-mv)
    P0[k] = P0[k]+(mv[k][:, None]*nn)@q.M.T; NX[k] = np.stack([x, t, z, np.where(up > .02, d, 9)], 1)
Nf = vnormals(P0, Tf)
def wavy(x, seed, *per):
    """smooth, repeatable noise along x, about -1 to 1"""
    g = np.random.RandomState(seed); return sum(np.sin(2*np.pi*x/p+g.rand()*6.28) for p in per)/len(per)**.5/1.2
def bell(x, w): return np.exp(-(x/w)**2)
flex = [math.radians(PD['fingers'][k][2])/math.radians(70) for k in range(4)]
A_ = {k: np.zeros(nf) for k in ('tip', 'pal', 'joint', 'crk', 'bone', 'side', 'nd', 'nprox', 'ndist', 'pale', 'pr', 'flush')}; A_['nd'][:] = 9; DISP = np.zeros(nf)
for q in D:
    k = np.where(idf == q.d)[0]; X = Rf[k]; a3 = (X-q.J[2])@q.y3; an = np.arctan2((X-q.c3)@q.p3, (X-q.c3)@q.s3); si = np.sin(an); lat = (X-q.c3)@q.s3; hw = q.hw3
    fx = min(1, max(0, flex[q.d-2])) if q.d > 1 else TIP; tf = a3/q.tip; bk = ss(.0, -.45, si); pm = ss(-.1, .45, si); h = np.zeros(len(k)); crk = np.zeros(len(k)); sd = 10*q.d
    x, t, d = NX[k, 0], NX[k, 1], np.maximum(NX[k, 3], .1); w = q.nw; prox = ss(q.tb+q.hb+1, q.tb, t); dist = ss(q.tf-q.hf-1, q.tf-.3*q.hf, t)
    # creases over the end joint, back: several short, uneven lines that relax as the joint bends and the skin tightens
    far = ss(1.2, 3.8, d); lines = ((-5.0, .5, .05), (-3.9, .72, .08), (-2.9, .85, .12), (-1.9, 1., .16), (-.9, .95, .17), (.1, .9, .14), (1.2, .7, .10), (2.5, .5, .06)); sg = .85 if q.d == 5 else 1; T1 = q.d == 1; loose = 1-(.93 if T1 else .75)*ss(.12, .75, fx)        # the loose skin over the joint is pulled smooth as the joint bends
    if T1: lines = ((-3.7, .92, .22), (-2.3, .50, .09), (-1.2, 1.12, .32), (.1, .62, .10), (1.5, 1.02, .27), (2.5, .45, .10), (3.9, 1.10, .30), (5.2, .60, .10), (6.6, .78, .15))       # thumb: four deep ones in an oval, finer ones between
    for j, (o_, le, de) in enumerate(lines):
        c = a3-sg*o_-(.62 if T1 else .34)*wavy(lat, sd+j, 15, 7.5)-(.045*lat*np.sin(j*1.9) if T1 else 0)-.07*wavy(lat, sd+j+7, 3.1)+(.013 if T1 else .018)*lat**2*np.clip((o_-.9)/2.5 if T1 else np.sign(o_+.7), -1, 1); m = bk*np.clip(1-(np.abs(lat+1.2*np.sin(j*2.4+q.d))/(hw*.92*le))**3, 0, 1)*(.65+.35*wavy(lat, sd+j+20, 4.1, 2.3)); g_ = m*(bell(c, .24)+.45*bell(c, .75) if T1 else bell(c, .17)+.4*bell(c, .42))
        h -= de*loose*g_*far; crk = np.maximum(crk, g_*far*de/(.42 if T1 else .17)*loose)
    if T1: h += .22*bk*loose*far*bell(a3-1, 4.6)*bell(lat, hw*.75)
    h += .10*bk*far*loose*bell(a3+1, 4)*wavy(a3+.5*wavy(lat, sd+30, 7), sd+31, 1.45, 2.3)*.6
    # palm-side crease at the end joint: one bowed main line, two partial ones
    for j, (o_, le, de) in enumerate(((-1.0, 1.15, .26), (.9, .62, .12), (-3.0, .7, .10), (-1.7, .5, .10)) if q.d > 1 else ((CREASE, 1.45, .34), (CREASE-1.9, 1.05, .13), (CREASE+2.3, .45, .04))):
        jt = np.random.RandomState(sd+j+90).uniform(-1, 1, 4); so = float(ss(.15, .75, TIP)) if T1 else 0.; o_ += .45*jt[0]*(1 if j else .4); le *= 1+.3*jt[1]*(j > 0); de *= 1+.3*jt[2]
        c = a3-o_-.02*jt[3]*lat-.30*wavy(lat, sd+j+40, 13, 6, 3.1)-(.022 if j != 2 else -.012)*lat**2; m = (ss(-.75, -.2, si) if T1 and j == 0 else pm)*np.clip(1-(np.abs(lat-3.*jt[3]*(j > 0))/(hw*le))**4, 0, 1)*(.75+.25*wavy(lat, sd+j+60, 5, 2.6)); g_ = m*(bell(c, .24+.5*so)+.45*bell(c, .75+.9*so))*(1-.62*so)
        if T1: de *= 1-(.45 if j == 0 else .65)*float(ss(0, 26, -BEND))          # leaning back stretches the skin: the creases go shallow
        h -= de*(1+.5*fx)*g_; crk = np.maximum(crk, (.9-.45*so)*g_*np.minimum(de/.26, 1.15))
    if T1:
        sg_ = -np.sign(q.s3@arr([1, 0, 0])) or 1; v_ = sg_*lat                  # from the index side (-) to the outer side (+)
        for j, (sl, le, de) in enumerate(((-.20, 1.2, .20), (-.46, 1.0, .17), (-.80, .8, .13))):
            c = a3-(CREASE-.6)-sl*(v_+hw*.85)-.25*wavy(lat, sd+j+140, 9, 4.3); g_ = ss(-.5, .1, si)*ss(-hw*.95, -hw*.6, v_)*(1-ss(hw*(le-1.1), hw*(le-.5), v_))*(bell(c, .24+.4*so)+.45*bell(c, .8+.8*so))*(1-.5*so); h -= de*ss(.3, .9, fx)*g_; crk = np.maximum(crk, .5*ss(.3, .9, fx)*g_)
    A_['tip'][k] = ss(.02, .7, tf) if T1 else ss(.2, 1., tf); A_['pal'][k] = ss(-.35, .6, si); A_['joint'][k] = bell(a3+.5, 4.2); A_['crk'][k] = np.clip(crk, 0, 1); A_['nd'][k] = d; A_['nprox'][k] = prox; A_['ndist'][k] = dist
    A_['pale'][k] = bk*(.75*fx*bell(a3+.3, 2.6)*bell(lat, hw*.6)+.35*max(0, CURL[q.d-2] if q.d > 1 else TIP)*ss(-4, -9, a3))
    tight = ss(.15, .85, fx)*(1. if T1 else .6); A_['bone'][k] = tight*bk*bell(a3+.6, 4.2 if T1 else 3.)*bell(lat, hw*.62); A_['side'][k] = (.35+.65*tight)*bell(a3+.6, 5.)*ss(hw*.5, hw*.95, np.abs(lat))*ss(-.95, -.2, -np.abs(si))
    A_['flush'][k] = np.random.RandomState(q.d).uniform(-1, 1)
    # finger prints: arcs rising round a core on the pad, one line every 0.62 mm
    yc = q.tip*(.34 if T1 else .50); u_, v_ = lat-.8*math.sin(q.d*2.1), a3-yc; ph = np.where(v_ > 0, np.hypot(u_, .82*v_), np.sqrt(u_**2*np.exp(v_*.12)+.02)+.0*v_)+np.where(v_ <= 0, -.55*v_*(1-np.exp(-(u_/3.)**2)), 0)+.35*wavy(u_, sd+80, 9, 5)
    A_['pr'][k] = ph; DISP[k] = h
A_['pr1'] = np.where(idf == 1, 1., 0.); A_['prm'] = np.clip(A_['pal'], 0, 1)*ss(.12, .4, A_['tip']+.0)*(dhf < 0); SkF = P0+Nf*(DISP*float(K.get('detail', 1)))[:, None]
A_['past'] = -dhf; A_['rest'] = Rf; ST_ = Tf; SkP = SkF; SA = A_

# the plates themselves: a grid bent to the arc, tucked under the folds, with a rounded free edge 0.45 mm thick
NP, NT, NA, nb_ = [], [], {k: [] for k in ('tn', 'nx', 'free', 'base', 'did')}, 0
for q in D:
    C, nn, ax, bx = q.NF; nu, nv = 81, 90; xs = np.linspace(-1, 1, nu)*(q.nw+.7); tf, tb = outline(q, xs); tb0 = np.minimum(tb-1.6, tf-1); v = np.linspace(0, 1, nv)[:, None]; te = tf-.18
    tuck = lambda x: .16*ss(.86, 1., np.abs(x)/q.nw)+.5*ss(1., 1.07, np.abs(x)/q.nw)                  # the sides dive under the folds
    tt_ = tb0+(te-tb0)*v; xx = np.broadcast_to(xs, tt_.shape); xx = np.sign(xx)*np.minimum(np.abs(xx), q.nw+.6*ss(q.tf-q.hf-.6, q.tf-q.hf-4., tt_)); zz = plate_z(q, xx, tt_)-tuck(xx); rows = [(xx, tt_, zz)]; H_ = .30; xe_ = xx[-1]
    for a in np.linspace(0, np.pi, 9)[1:]: rows.append((xe_[None], (te+.18*np.sin(a))[None], (plate_z(q, xe_, te)-tuck(xe_)-H_/2+H_/2*np.cos(a))[None]))
    rows.append((xe_[None], (te-1.6)[None], (plate_z(q, xe_, te-1.6)-tuck(xe_)-H_)[None])); xx, tt_, zz = (np.vstack([r_[i] for r_ in rows]) for i in range(3)); nr = len(xx)
    pt = C+xx[..., None]*bx+tt_[..., None]*ax+zz[..., None]*nn; NP.append(pt.reshape(-1, 3)@q.M.T+q.o); g = np.arange(nr*nu).reshape(nr, nu)+nb_; nb_ += nr*nu
    a, b, c, e = g[:-1, :-1].ravel(), g[:-1, 1:].ravel(), g[1:, 1:].ravel(), g[1:, :-1].ravel(); T_ = np.vstack([np.stack([a, b, c], 1), np.stack([a, c, e], 1)])
    p_ = pt.reshape(-1, 3); f0 = T_[len(T_)//4]-g[0, 0]; T_ = T_ if np.cross(p_[f0[1]]-p_[f0[0]], p_[f0[2]]-p_[f0[0]])@nn > 0 else T_[:, ::-1]; NT.append(T_)
    TF, TB = np.broadcast_to(tf, xx.shape), np.broadcast_to(tb, xx.shape); L_ = q.tf-q.tb
    for k_, v_ in dict(tn=(tt_-q.tb)/L_, nx=xx/q.nw, free=TF-tt_, base=tt_-TB, did=np.full(xx.shape, float(q.d))).items(): NA[k_].append(np.asarray(v_, float).ravel())
NP = np.vstack(NP); NT = np.vstack(NT); NA = {k_: np.concatenate(v_) for k_, v_ in NA.items()}; log('plates', len(NP))

if K.get('rollprobe'):                                                    # what the camera sees of the thumbnail, and what it would see with the end segment rolled about its bone
    q = D[0]; C, nn, ax, bx = q.NF; k = idf == 1; k &= ((Rf-q.J[2])@q.y3 > 0); A = (P0[k]-q.o)@q.M; NA_ = vnormals(P0, Tf)[k]@q.M; b = NA['did'] == 1; B = (NP[b]-q.o)@q.M; tn_, nx_, fr_, ba_ = (NA[z_][b] for z_ in ('tn', 'nx', 'free', 'base'))
    ok = (np.abs(nx_) <= 1) & (ba_ >= 0) & (fr_ >= 0); B, nx_, tn_ = B[ok], nx_[ok], tn_[ok]; Xl_, Tl_ = (B-C)@bx, (B-C)@ax; nB = nrm(nn+np.clip(Xl_/q.nr, -.9, .9)[:, None]*bx/np.sqrt(1-np.clip(Xl_/q.nr, -.9, .9)**2)[:, None])
    v0 = q.M.T@nrm(arr([-.12, .07, .99])); print('ROLL view in the thumb frame: side', (v0@bx).round(2), 'along', (v0@ax).round(2), 'nail', (v0@nn).round(2)); up_v = None
    for ro in range(-40, 45, 5):
        a_ = math.radians(ro); y_ = q.y3; c_, s_ = math.cos(a_), math.sin(a_); v = v0*c_+np.cross(y_, v0)*s_+y_*(y_@v0)*(1-c_)
        e1 = nrm(ax-v*(ax@v)); e2 = np.cross(v, e1); vis = nB@v > .03; s0 = np.median((B@e1)[(np.abs(tn_-.5) < .06) & (np.abs(nx_) < .4)]); sa = A@e1; w_ = np.abs(sa-s0) < .5; wb = (np.abs(B@e1-s0) < .5) & vis; sk = (A@e2)[w_]; allw = np.r_[sk, (B@e2)[wb]]
        br = np.ptp(allw); nw_ = np.ptp((B@e2)[wb]) if wb.any() else 0; Lv = np.ptp((B@e1)[vis]) if vis.any() else 0; print('ROLL', ro, 'nail width share', (nw_/br).round(2), 'nail length / breadth', (Lv/br).round(2), 'length mm', round(float(Lv), 1), 'breadth mm', br.round(1), 'flesh past the nail mm', (sa.max()-(B@e1)[vis].max()).round(1) if vis.any() else None)
    raise SystemExit
# ---------------------------------------------------------------- materials
class N:
    def __init__(s, name):
        s.m = bpy.data.materials.new(name); s.m.use_nodes = True; s.n = s.m.node_tree.nodes; s.l = s.m.node_tree.links; s.b = s.n['Principled BSDF']
    def put(s, k, v):
        if hasattr(v, 'node'): s.l.new(v, s.b.inputs[k])
        else: s.b.inputs[k].default_value = v
    def at(s, name, out='Fac'): a = s.n.new('ShaderNodeAttribute'); a.attribute_name = name; return a.outputs[out]
    def op(s, kind, a, b=None, c=None, clamp=False):
        q = s.n.new('ShaderNodeMath'); q.operation = kind; q.use_clamp = clamp
        for i, x in enumerate((a, b, c)):
            if x is None: continue
            if isinstance(x, (int, float)): q.inputs[i].default_value = x
            else: s.l.new(x, q.inputs[i])
        return q.outputs[0]
    def add(s, *a):
        r = a[0]
        for x in a[1:]: r = s.op('ADD', r, x)
        return r
    def mul(s, *a):
        r = a[0]
        for x in a[1:]: r = s.op('MULTIPLY', r, x)
        return r
    def ramp(s, x, a, b, lo=0., hi=1.):
        q = s.n.new('ShaderNodeMapRange'); q.interpolation_type = 'SMOOTHSTEP'; s.l.new(x, q.inputs['Value'])
        for k, v in (('From Min', a), ('From Max', b), ('To Min', lo), ('To Max', hi)): q.inputs[k].default_value = v
        return q.outputs['Result']
    def gauss(s, x, w): y = s.op('DIVIDE', x, w); return s.op('EXPONENT', s.op('MULTIPLY', s.op('MULTIPLY', y, y), -1.))
    def noise(s, vec, scale, detail=1., rough=.5):
        q = s.n.new('ShaderNodeTexNoise'); s.l.new(vec, q.inputs['Vector']); q.inputs['Scale'].default_value = scale; q.inputs['Detail'].default_value = detail; q.inputs['Roughness'].default_value = rough; return q.outputs[0]
    def xyz(s, x, y, z=0.):
        q = s.n.new('ShaderNodeCombineXYZ')
        for i, v in enumerate((x, y, z)):
            if isinstance(v, (int, float)): q.inputs[i].default_value = v
            else: s.l.new(v, q.inputs[i])
        return q.outputs[0]
    def mix(s, f, a, b):
        q = s.n.new('ShaderNodeMix'); q.data_type = 'RGBA'; 
        for i, v in ((0, f), (6, a), (7, b)):
            if isinstance(v, (int, float)): q.inputs[i].default_value = v
            elif isinstance(v, tuple): q.inputs[i].default_value = (*v, 1)
            else: s.l.new(v, q.inputs[i])
        return q.outputs[2]
    def scale(s, col, f):
        q = s.n.new('ShaderNodeVectorMath'); q.operation = 'SCALE'
        if isinstance(col, tuple): q.inputs[0].default_value = col
        else: s.l.new(col, q.inputs[0])
        s.l.new(f, q.inputs[3]); return q.outputs[0]
    def vmul(s, v, k):
        q = s.n.new('ShaderNodeVectorMath'); q.operation = 'MULTIPLY'; s.l.new(v, q.inputs[0]); q.inputs[1].default_value = k; return q.outputs[0]
    def bump(s, h, dist=1., strength=1., prev=None):
        q = s.n.new('ShaderNodeBump'); q.inputs['Strength'].default_value = strength; q.inputs['Distance'].default_value = dist; s.l.new(h, q.inputs['Height'])
        if prev is not None: s.l.new(prev, q.inputs['Normal'])
        return q.outputs[0]
GREEN = tuple(map(float, K['green'].split(','))) if 'green' in K else (.037, .212, .132)
def touch(g, dist, lo, hi, low):
    """a soft, narrow shadow where two surfaces meet: what is hidden within a few mm"""
    a = g.n.new('ShaderNodeAmbientOcclusion'); a.samples = 8; a.inputs['Distance'].default_value = dist
    return g.ramp(a.outputs['AO'], lo, hi, low, 1.)
def knit():
    g = N('knit'); u, v, dh, sm_, si, st, pn = (g.at(a) for a in names[:7])
    pick = lambda c, a, b: g.op('ADD', b, g.mul(g.op('GREATER_THAN', c, 0.), g.op('SUBTRACT', a, b)))
    onT = g.at('psel'); u = pick(onT, pick(g.at('selt'), g.at('ut0'), g.at('ut1')), pick(g.at('sel'), u, g.at('u1'))); v = pick(onT, g.at('vt'), v)
    for k, x in {'Metallic': 0., 'IOR': 1.5, 'Diffuse Roughness': .6, 'Specular IOR Level': .28, 'Sheen Weight': .16, 'Sheen Roughness': .45, 'Sheen Tint': (.5, .85, .7, 1)}.items(): g.put(k, x)
    rs = g.at('rest', 'Vector')
    wob = g.mul(g.op('SUBTRACT', g.noise(g.vmul(rs, (.12, .05, .12)), 1., 1.), .5), 1.2); per = float(K.get('rib', 1.7))
    lw = g.n.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = .5; face = g.op('SUBTRACT', 1., lw.outputs['Facing'])
    seam = g.op('MAXIMUM', g.mul(g.gauss(sm_, .42), g.at('near_main')), g.mul(g.gauss(si, .36), .8, g.at('near_side'))); hemg = g.gauss(g.op('SUBTRACT', dh, HB), .32); clear = g.op('SUBTRACT', 1., g.op('MAXIMUM', g.mul(g.gauss(sm_, .9), g.at('near_main')), g.ramp(dh, HB-.3, HB+.2, 1, 0)), clamp=True)
    # wales: soft 2 mm ribs standing in for the real gauge; courses are far finer and only felt as heather
    wave = g.op('COSINE', g.mul(g.add(u, wob), 2*math.pi/per)); amt = g.mul(g.ramp(face, .35, .8), clear, g.ramp(g.op('ABSOLUTE', onT), .5, 3.5, .0, 1.))
    rd = float(K.get('ribdepth', .03)); ribh = g.mul(wave, amt, rd, g.ramp(st, 0, 1, 1., 1.4), g.ramp(pn, 0, 1, 1., 1.25))
    fine_ = g.noise(rs, 1.15, 2., .6); heath = g.noise(g.vmul(rs, (.55, .2, .55)), 1., 2., .55); big = g.noise(g.vmul(rs, (.05, .04, .05)), 1., 1.)
    inband = g.mul(g.ramp(dh, HB-.45, HB-.1, 1, 0), g.ramp(dh, .1, .7)); bandr = g.mul(g.op('COSINE', g.mul(u, 2*math.pi/(per*2/3))), inband, g.ramp(face, .35, .8))   # finer ribs in the hem band
    hst = g.mul(g.gauss(g.op('SUBTRACT', dh, HB+.55), .22), g.ramp(g.op('SINE', g.mul(u, 2*math.pi/1.7)), -.5, .1))                                       # a line of stitches just above it
    taut = g.at('knuckle'); soft_ = g.op('SUBTRACT', 1., g.mul(taut, .4), clamp=True); ribh = g.mul(ribh, soft_)
    h = g.add(ribh, g.mul(fine_, .06, clear, soft_), g.mul(seam, -.21), g.mul(hemg, -.12), g.mul(bandr, .022), g.mul(hst, -.02))
    g.put('Normal', g.bump(h))
    ao = g.n.new('ShaderNodeAmbientOcclusion'); ao.samples = 6; ao.inputs['Distance'].default_value = 14.; pocket = g.ramp(ao.outputs['AO'], .30, .72); edge_ = g.ramp(face, .15, .55); pocket = g.op('MAXIMUM', pocket, edge_)   # 0 = grazing cloth deep between two fingers
    dull = g.op('SUBTRACT', 1., g.op('MULTIPLY', g.at('web'), 1.6), clamp=True); dull = g.op('MAXIMUM', dull, g.ramp(face, .45, .75)); g.put('Sheen Weight', g.mul(pocket, dull, .16)); g.put('Specular IOR Level', g.mul(pocket, dull, g.ramp(taut, 0, 1, .28, .42)))
    gain = g.mul(g.op('MINIMUM', g.op('SUBTRACT', 1., g.mul(g.at('palmy'), g.op('SUBTRACT', 1., touch(g, 17., .38, .92, .32)))), g.ramp(pocket, 0, 1, .30, 1.)), g.ramp(heath, .3, .7, .94, 1.06), g.ramp(fine_, .3, .7, .95, 1.05), g.ramp(big, .3, .7, .96, 1.04), g.ramp(seam, 0, 1, 1., .68), g.op('ADD', 1., g.mul(bandr, .05)), g.ramp(hst, 0, 1, 1., .96), g.ramp(hemg, 0, 1, 1., .72), g.ramp(st, 0, 1, 1., 1.09), g.op('ADD', 1., g.mul(wave, amt, .05)), g.ramp(pn, 0, 1, 1., .93), g.ramp(taut, 0, 1, 1., 1.14))
    lift_ = float(K.get('lift', .017))*float(1-ss(.72, .81, curlm))
    if lift_ > 0: g.put('Emission Color', (.40, 1., .82, 1)); g.put('Emission Strength', g.mul(g.op('MAXIMUM', g.op('SUBTRACT', 1., pocket, clamp=True), g.mul(g.op('MULTIPLY', g.at('web'), 2., clamp=True), g.ramp(ao.outputs['AO'], .12, .5, 1., 0.))), lift_))     # deep between two fingers the cloth is as dark as the page, not blacker
    g.put('Base Color', g.scale(GREEN, gain) if K.get('mode') != 'fold' else g.mix(g.ramp(g.at('fold'), -.3, .5), (0, 0, 0), (1, 1, 1))); g.put('Roughness', g.mul(g.ramp(heath, .3, .7, .70, .78), g.ramp(taut, 0, 1, 1., .84))); return g.m
def skin(ev=0.):
    g = N('skin'); r = g.at('rest', 'Vector'); tip, pal, jo, crk, bone, side_, nd, prox, dist, pale, pr, prm, flush = (g.at(a) for a in ('tip', 'pal', 'joint', 'crk', 'bone', 'side', 'nd', 'nprox', 'ndist', 'pale', 'pr', 'prm', 'flush'))
    n1 = g.noise(r, .13, 3., .55); n2 = g.noise(r, .42, 3., .6); n3 = g.noise(r, 1.5, 3., .65); n4 = g.noise(r, 3.4, 2., .6)
    dors = g.op('SUBTRACT', 1., pal, clamp=True); out = 1.
    # base tone, then blood: redder pads, joints and nail folds, paler where the skin is pulled tight
    c = g.mix(g.ramp(n1, .30, .70), (.56, .315, .215), (.66, .415, .305))
    red = g.add(g.mul(tip, pal, .70), g.mul(tip, dors, .66), g.mul(jo, g.op('SUBTRACT', 1., bone, clamp=True), .42), g.mul(side_, .40), g.mul(flush, .07), g.mul(g.at('pr1'), tip, pal, .22)); red = g.mul(red, g.mix(g.mul(tip, pal), g.xyz(*(g.ramp(n2, .28, .72, .55, 1.25),)*3), (.80, .80, .80))); c = g.mix(g.op('MINIMUM', red, .85), c, (.60, .195, .145))
    even = g.op('SUBTRACT', 1., g.mul(tip, pal, .75), clamp=True); c = g.mix(g.mul(g.ramp(n2, .46, .72), .36, even), c, (.55, .20, .15)); c = g.mix(g.mul(g.ramp(n3, .50, .80), .16, even), c, (.42, .19, .125)); c = g.mix(g.mul(g.ramp(n3, .50, .22), .14, even), c, (.76, .53, .41))
    c = g.mix(g.mul(pale, .62), c, (.74, .52, .405)); c = g.mix(g.mul(g.gauss(g.op('SUBTRACT', nd, .3), 1.3), .42), c, (.56, .170, .135))
    c = g.mix(g.mul(bone, .48), c, (.76, .54, .43)); c = g.mix(g.mul(crk, .46), c, (.40, .120, .080))
    c = g.mix(g.mul(prox, g.gauss(g.op('SUBTRACT', nd, .1), .16), .12), c, (.74, .53, .43))                                     # dry cuticle
    prt = g.op('COSINE', g.mul(g.add(pr, g.mul(n2, .5)), 2*math.pi/.62)); prm = g.mul(prm, g.ramp(n2, .3, .6, .5, 1.), out, g.ramp(g.at('pr1'), 0, 1, 1., .75))
    c = g.mix(g.mul(prm, g.ramp(prt, .2, -1.), .14+.05*ev), c, (.42, .15, .11))
    vo = g.n.new('ShaderNodeTexVoronoi'); vo.feature = 'DISTANCE_TO_EDGE'; vo.inputs['Scale'].default_value = 1.05; g.l.new(g.vmul(r, (1.15, .8, 1.15)), vo.inputs['Vector']); cell = g.ramp(vo.outputs['Distance'], .0, .16)   # the fine net of lines on the back of a finger
    vp = g.n.new('ShaderNodeTexVoronoi'); vp.inputs['Scale'].default_value = 1.25; g.l.new(r, vp.inputs['Vector']); pit = g.ramp(vp.outputs['Distance'], .30, .05)          # pores, about 0.8 mm apart
    lp = g.n.new('ShaderNodeLightPath'); c = g.mix(g.mul(g.op('SUBTRACT', 1., lp.outputs['Is Camera Ray']), .9), c, (.30, .29, .28))   # skin lit by its neighbour should not turn orange
    h = g.add(g.mul(prt, prm, .013+.008*ev), g.mul(cell, dors, out, .006), g.mul(n4, out, .042+.03*ev), g.mul(n3, out, .035+.05*ev), g.mul(pit, out, -.016-.012*ev)); g.put('Normal', g.bump(h))
    rough = g.xyz(*(g.add(g.ramp(n3, .3, .7, .42, .56), g.mul(tip, pal, -.03), g.mul(crk, .08), g.mul(bone, -.10)),)*3); tc_ = touch(g, 13., .32, .86, .40+.45*ev); g.put('Base Color', g.scale(c, tc_)); g.put('Roughness', rough); g.put('Specular IOR Level', g.mul(tc_, .42)); g.put('IOR', 1.42)
    if ev > 0:                                                              # end-on fingertips: matt skin; the nails keep their shine as far as they are shown
        g.put('Specular IOR Level', g.mul(tc_, .42*(1-.85*ev))); g.put('Roughness', g.mix(ev, rough, (.72, .72, .72)))
    g.put('Subsurface Weight', .75); g.put('Subsurface Radius', (1., .45, .30)); g.put('Subsurface Scale', float(K.get('sss', .36))); return g.m
def nail(ev=0.):
    """the plate: translucent, a little pinker and cooler than the skin, one soft highlight along it"""
    g = N('nail'); tn, nx, free, base, did = (g.at(a) for a in ('tn', 'nx', 'free', 'base', 'did')); r = g.at('rest', 'Vector')
    n2 = g.noise(r, .35, 2., .5); c = g.mix(g.ramp(g.add(tn, g.mul(n2, .3)), .05, 1.15), (.590, .225, .225), (.665, .300, .285))
    c = g.mix(g.ramp(free, .26, .12, 0., .55*(1-.5*ev)), c, (.80, .56, .50)); c = g.mix(g.mul(g.ramp(free, .62, .34, 0., .72), g.ramp(did, 1.4, 1.6, 1., 0.)), c, (.86, .66, .59)); c = g.mix(g.mul(g.ramp(g.op('ABSOLUTE', nx), .84, 1.0), .30), c, (.52, .16, .15))   # hair-thin paler edge; redder where it dips under the folds
    ridge = g.noise(g.xyz(g.mul(nx, 9.), g.mul(tn, .5), did), 1., 1.); h = g.add(g.mul(ridge, .012), g.mul(g.noise(r, .5, 1.), .05)); g.put('Normal', g.bump(h))
    a = g.n.new('ShaderNodeAmbientOcclusion'); a.samples = 6; a.inputs['Distance'].default_value = 1.6; c = g.scale(c, g.ramp(a.outputs['AO'], .25, .85, .62, 1.)); tc_ = touch(g, 13., .32, .86, .40+.45*ev)
    g.put('Base Color', g.scale(c, tc_)); g.put('Roughness', float(K.get('nr', .37))+.10*ev); g.put('Specular IOR Level', g.mul(tc_, .50*(1-.55*ev))); g.put('IOR', 1.5)
    g.put('Subsurface Weight', .6); g.put('Subsurface Radius', (1., .42, .32)); g.put('Subsurface Scale', .30); return g.m
def clay():
    g = N('clay'); g.put('Base Color', (.4, .4, .4, 1)); g.put('Roughness', .6); return g.m
CL = K.get('mode') == 'clay'
mesh_obj('sleeve', GP, GT, GA, clay() if CL else knit()); # frames 11 to 17 look at the fingertips end-on: there the fingers' skin gets its own even light (EV = its share)
NA['rest'] = NP; fn_ = NA['did'][NT[:, 0]] > 1
def sub(name, P, T, A, f, mat):
    t = T[f]; u = np.unique(t); m_ = np.full(len(P), -1); m_[u] = np.arange(len(u)); return mesh_obj(name, P[u], m_[t], {k: v[u] for k, v in A.items()}, mat)
if EV <= 0 or CL: mesh_obj('skin', SkP, ST_, SA, clay() if CL else skin()); mesh_obj('nails', NP, NT, NA, clay() if CL else nail()); TIPS = None
else:
    fg = idf[ST_[:, 0]] > 1
    sub('skin', SkP, ST_, SA, ~fg, skin()); sub('nails', NP, NT, NA, ~fn_, nail()); TIPS = [sub('tips', SkP, ST_, SA, fg, skin(EV)), sub('tipnails', NP, NT, NA, fn_, nail(EV))]
log('even light', EV); log('built')
if K.get('mode') == 'mask':
    for o in S.collection.objects:
        if o.type == 'MESH' and o.data.materials:
            g = N('m'); g.put('Base Color', (0, 0, 0, 1)); g.put('Specular IOR Level', 0.); g.put('Emission Color', (1, 0, 0, 1) if 'nails' in o.name else (0, 0, 1, 1) if o.name == 'sleeve' else (0, 1, 0, 1)); g.put('Emission Strength', 1.); o.data.materials[0] = g.m
if 'back' in K:                                                         # one nail straight from its back: the whole hand is turned in front of the camera and the lights
    q = D[int(K['back'])-1]; C, nn, ax, bx = q.NF; mid = float(K['at']) if 'at' in K else (q.tb+q.ttip)/2; Q = np.stack([q.M@np.cross(ax, nn), q.M@ax, q.M@nn]); a_ = math.radians(-7); e2 = math.radians(4)
    zc = np.array([math.sin(a_)*math.cos(e2), math.sin(e2), math.cos(a_)*math.cos(e2)]); xc = nrm(np.cross([0, 1, 0], zc)); W_ = np.stack([xc, np.cross(zc, xc), zc], 1)@Q; c0 = q.M@(C+ax*mid+nn*plate_z(q, 0., mid))+q.o
    import mathutils
    for o in S.collection.objects:
        if o.type == 'MESH': o.matrix_world = mathutils.Matrix([list(W_[i_])+[float((np.array([float(K.get('cx', -7)), float(K.get('cy', 66)), 20.])-W_@c0)[i_])] for i_ in range(3)]+[[0, 0, 0, 1]])
        if o.name == 'sleeve': o.hide_render = K.get('sleeve', '1') == '0'

# ---------------------------------------------------------------- camera and light
FR = float(K.get('frame', 276)); cy = float(K.get('cy', 66)); c = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', c); S.collection.objects.link(co); S.camera = co
c.lens = 135; c.sensor_fit = 'VERTICAL'; c.sensor_height = 36; dist = FR*135/36; c.clip_start = 10; c.clip_end = 6000
az, el = math.radians(float(K.get('az', -7))), math.radians(float(K.get('el', 4))); ctr = V((float(K.get('cx', -7)), cy, 20))
co.location = ctr+V((math.sin(az)*math.cos(el), math.sin(el), math.cos(az)*math.cos(el)))*dist; 
z_ = (co.location-ctr).normalized(); x_ = V((0, 1, 0)).cross(z_).normalized(); co.rotation_euler = H.M((x_, z_.cross(x_), z_)).transposed().to_euler()
def area(a, e, sz, d, k, col=(1, 1, 1), at=(0, 70, 10)):
    a, e = math.radians(a), math.radians(e); p = V((math.sin(a)*math.cos(e), math.sin(e), math.cos(a)*math.cos(e)))*d
    l = bpy.data.lights.new('l', 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y = sz; l.energy = k*math.pi**2*d*d; l.color = col
    o = bpy.data.objects.new('l', l); S.collection.objects.link(o); o.location = V(at)+p; o.rotation_euler = (-p).to_track_quat('-Z', 'Y').to_euler()
def link(l, name, objs=None, block=None):
    c_ = bpy.data.collections.new(name)
    for x in objs: c_.objects.link(x)
    l.light_linking.receiver_collection = c_
    if block is not None: l.light_linking.blocker_collection = bpy.data.collections.new(name+' block')
LK = [float(x) for x in K.get('lights', '2.0,.29,1.1,.5').split(',')]
area(-58, 40, (300, 300), 700, LK[0], (1, .955, .90)); area(34, -12, (800, 800), 950, LK[1], (.86, .95, 1)); area(138, 18, (110, 620), 650, LK[2], (.88, .96, 1)); area(-142, 22, (110, 620), 650, LK[3], (.90, .97, 1))
area(-42, -30, (900, 900), 950, float(K.get('low', .135+.145*fh)), (.94, .98, 1)); area(-20, -34, (260, 260), 600, float(K.get('mound', .19)), (.98, 1, .98), (-20, 20, 10)); w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.064, .075, .072, 1)
NAILS = [o for o in S.collection.objects if o.type == 'MESH' and 'nails' in o.name]
RIMS = [o for o in S.collection.objects if o.type == 'LIGHT'][2:4]
if TIPS:
    REST = [o for o in S.collection.objects if o.type == 'MESH' and o not in TIPS and not o.hide_render]; keep_ = {0: 1-EV, 1: 1., 2: 1-float(K.get('rim', .85))*EV, 3: 1-float(K.get('rim', .85))*EV, 4: 1., 5: 1.}
    for i_, l in enumerate([o for o in S.collection.objects if o.type == 'LIGHT']):
        if keep_[i_] == 1: continue
        t = l.copy(); t.data = l.data.copy(); S.collection.objects.link(t); t.data.energy *= keep_[i_]; link(l, f'rest{i_}', REST); link(t, f'tips{i_}', TIPS); RIMS += [t] if i_ in (2, 3) else []
    a_, e_, k_ = (float(x) for x in K.get('soft', '-52,44,1.75').split(',')); area(a_, e_, (900, 900), 800, k_*EV, (1, .965, .925)); link(S.collection.objects[-1], 'soft', TIPS, block=True)
# skin seen edge-on mirrors the two lights behind the hand as burnt-white glints: on skin they keep their soft part and only a trace of the reflection
SKIN = [o for o in S.collection.objects if o.type == 'MESH' and o.name in ('skin', 'tips')]
for i_, l in enumerate(RIMS if not CL else []):
    c_ = l.light_linking.receiver_collection; on_ = list(c_.objects) if c_ else [o for o in S.collection.objects if o.type == 'MESH' and not o.hide_render]; sk = [o for o in on_ if o in SKIN]
    if not sk: continue
    for soft_, k_ in ((True, 1.), (False, float(K.get('glint', .10)))):
        t = l.copy(); t.data = l.data.copy(); S.collection.objects.link(t); t.data.energy *= k_; link(t, f'skin rim {i_} {soft_}', sk); t.visible_glossy = not soft_; t.visible_diffuse = soft_; t.visible_transmission = soft_
    rest_ = [o for o in on_ if o not in SKIN]
    if rest_: link(l, f'rim {i_}', rest_)
    else: l.hide_render = True
nl = [float(x) for x in K.get('nail', '-14,42,1.0,620').split(',')]
if nl[2] > 0 and not CL: area(nl[0], nl[1], (nl[3], nl[3]), 700, nl[2]*(1-.8*EV), (1, .985, .97)); S.collection.objects[-1].visible_diffuse = False; S.collection.objects[-1].visible_transmission = False; link(S.collection.objects[-1], 'nail light', NAILS, block=True)      # a weak light for the nails alone, so that each keeps one long soft highlight
S.render.engine = 'CYCLES'; cy_ = S.cycles; cy_.device = 'CPU'; cy_.use_light_tree = False; cy_.samples = int(K.get('spp', 64)); cy_.use_adaptive_sampling = True; cy_.adaptive_threshold = .015; cy_.use_denoising = K.get('mode') != 'mask'
cy_.denoiser = 'OPENIMAGEDENOISE'; cy_.denoising_input_passes = 'RGB_ALBEDO_NORMAL'; cy_.denoising_prefilter = 'ACCURATE'; cy_.max_bounces = 6; cy_.seed = 7; cy_.sample_clamp_indirect = 4
sc = float(K.get('scale', 2)); S.render.resolution_x, S.render.resolution_y = int(430*sc), int(560*sc); S.render.film_transparent = True; cy_.film_transparent_glass = False
if 'crop' in K: S.render.use_border = S.render.use_crop_to_border = True; S.render.border_min_x, S.render.border_min_y, S.render.border_max_x, S.render.border_max_y = map(float, K['crop'].split(','))
S.view_settings.view_transform = 'Raw' if K.get('mode') == 'mask' else K.get('view', 'AgX'); S.view_settings.look = K.get('look', 'AgX - Medium High Contrast' if K.get('view', 'AgX') == 'AgX' and K.get('mode') != 'mask' else 'None'); S.view_settings.exposure = float(K.get('exp', 0))
S.render.image_settings.file_format = 'PNG'; S.render.image_settings.color_mode = 'RGBA'; S.render.filepath = OUT
bpy.ops.render.render(write_still=True)
if 'crop' not in K and float(K.get('fade', 8)) > 0:                       # the forearm melts away over the last part of the frame
    im = bpy.data.images.load(OUT); im.alpha_mode = 'CHANNEL_PACKED'; w_, h_ = im.size; px = np.empty(w_*h_*4, np.float32); im.pixels.foreach_get(px); px = px.reshape(h_, w_, 4)
    px[..., 3] *= ss(0, 1, (np.arange(h_)+.5)/(h_*float(K.get('fade', 8))/100))[:, None]; im.pixels.foreach_set(px.ravel()); im.filepath_raw = OUT; im.file_format = 'PNG'; im.save()
if K.get('mode') == 'mask' and 'back' in K:                              # ratios as they stand in the picture
    im = bpy.data.images.load(OUT); im.colorspace_settings.name = 'Non-Color'; w_, h_ = im.size; px = np.empty(w_*h_*4, np.float32); im.pixels.foreach_get(px); px = px.reshape(h_, w_, 4)[::-1]; q = D[int(K['back'])-1]
    nl_ = (px[..., 0] > .5) & (px[..., 1] < .5); fl = px[..., 3] > .5; ys, xs_ = np.where(nl_); cx_ = int(round(np.median(xs_))); col = np.where(nl_[:, cx_])[0]; row = (col.min()+col.max())//2; wid = max(np.ptp(np.where(nl_[y])[0])+1 for y in range(ys.min(), ys.max()))
    l_ = cx_
    while l_ > 0 and fl[row, l_]: l_ -= 1
    r_ = cx_
    while r_ < w_-1 and fl[row, r_]: r_ += 1
    top_ = col.min()
    while top_ > 0 and fl[top_, cx_]: top_ -= 1
    F_ = r_-l_-1; log('RATIOS digit', q.d, 'width/F %.2f (%.2f)  length/width %.2f (%.2f)  bare/F %.2f (%.2f)' % (wid/F_, NW[q.d], (np.ptp(col)+1)/wid, NLEN[q.d], (col.min()-top_-1)/F_, BARE[q.d]))
log('done')
