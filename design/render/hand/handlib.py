"""The hand and forearm fitted to published adult averages, and its 51 poses, one for every 2 % of bend.

    from handlib import *
    ob, ao, I = build()               # mesh 'hand' (7339 points), armature modifier, vertex groups, UVs
    set_frame(ob, ao, I, n)           # n = 1..51: pose AND every corrective (shape keys 'f01'..'f51')
    pose(ao, I, **frame_pose(n))      # bones only, no correctives

share(n) = (n-1)/50 is the share of bend in every finger; for a measured share s, n = round(50*s)+1.
The correctives are shape keys in the REST position, one per pose, so the armature modifier stays as it was and
the evaluated mesh is the finished hand.  A copy of `ob` (or part of it, e.g. a sleeve cut from its faces) keeps the
shape keys and the vertex groups; give it the same armature modifier and call set_frame(copy, ao, I, n) on it too.
rest(), offsets(n) and opened(), the posed open hand, return plain lists of points.
Hand space, in mm: x toward the little finger (viewer's right), y toward the fingertips, z out of the palm toward
the viewer, origin at the wrist crease."""
import bpy, sys, os, math, importlib.util
import numpy as np
from mathutils import Vector as V, Matrix as M
HERE=os.path.dirname(os.path.abspath(__file__))+'/'
_s=importlib.util.spec_from_file_location('handlib_base',HERE+'base.py'); _b=importlib.util.module_from_spec(_s); _s.loader.exec_module(_b)
_s=importlib.util.spec_from_file_location('hand_motion',HERE+'motion.py'); _m=importlib.util.module_from_spec(_s); _s.loader.exec_module(_m)
_load0,_build0=_b.load,_b.build
FING,frame,pose=_b.FING,_b.frame,_b.pose
OPEN,RELAX,FIST,frame_pose,share=_m.OPEN,_m.RELAX,_m.FIST,_m.frame_pose,_m.share
_z=np.load(HERE+'hand.npz')
def load():
    """the base mesh with the points and joints of the fit"""
    vs,uv,faces,J,own=_load0(); ix=sorted({i for f,_ in faces for i in f})
    for k,i in enumerate(ix): vs[i]=V(_z['rest'][k])
    return vs,uv,faces,{n:[V(a),V(b)] for n,(a,b) in((n,_z['J_'+n]) for n in J)},own
def _divide(ob):
    """swap the old mesh for the divided one: faces, weights, UVs and rest positions from hand.npz.  Old face f becomes faces 4f..4f+3"""
    old=ob.data; fp,F2,W=_z['face_parents'],_z['faces'],_z['weights']; assert [tuple(p.vertices) for p in old.polygons]==[tuple(int(i) for i in f) for f in fp],'faces out of order'
    uv=np.empty(len(old.loops)*2,np.float32); old.uv_layers['UVMap'].data.foreach_get('uv',uv); uv=uv.reshape(-1,4,2); c=uv.mean(1); nx,pv=.5*(uv+np.roll(uv,-1,1)),.5*(uv+np.roll(uv,1,1))
    me=bpy.data.meshes.new('hand'); me.from_pydata(_z['rest'].tolist(),[],F2.tolist()); l=me.uv_layers.new(name='UVMap'); l.data.foreach_set('uv',np.stack([uv,nx,np.repeat(c[:,None],4,1),pv],2).reshape(-1).astype(np.float32))
    me.polygons.foreach_set('use_smooth',np.ones(len(F2),bool)); ob.data=me; bpy.data.meshes.remove(old)
    for k,n in enumerate(str(g) for g in _z['groups']):
        vg=ob.vertex_groups.get(n) or ob.vertex_groups.new(name=n); w=W[:,k]
        for i in np.nonzero(w>1e-5)[0]: vg.add([int(i)],float(w[i]),'REPLACE')
def build(*_):
    _b.load=load                    # the base build() calls load(); give it this one
    try: ob,ao,I=_build0()
    finally: _b.load=_load0
    _divide(ob)
    # the thumb bends about its own axis, across the nail
    I['rest'].update({n:(V(_z['s_'+n]),V(_z['d_'+n])) for n in I['order']})
    ob.shape_key_add(name='Basis',from_mix=False); co=np.array([v.co for v in ob.data.vertices])
    for n in range(1,len(_z['off'])+1): k=ob.shape_key_add(name=f'f{n:02d}',from_mix=False); k.data.foreach_set('co',(co+_z['off'][n-1]).ravel().astype(np.float32)); k.value=0
    return ob,ao,I
def set_frame(ob,ao,I,n):
    """pose the bones for frame n and switch on that frame's corrective"""
    n=int(n); p=pose(ao,I,**frame_pose(n)); ks=ob.data.shape_keys
    if ks:
        for k in ks.key_blocks[1:]:
            if len(k.name)==3 and k.name[0]=='f' and k.name[1:].isdigit(): k.value=1.0 if int(k.name[1:])==n else 0.0
    bpy.context.view_layer.update(); return p
def rest(): return _z['rest'].copy()
def offsets(n): return _z['off'][n-1].copy()
def opened(): return _z['open'].copy()
