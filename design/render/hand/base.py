"""Builds the MakeHuman left hand and forearm in Blender, posed by joint angles.
Hand space, in mm: x toward the little finger (viewer's right), y toward the fingertips,
z out of the palm toward the viewer, origin at the wrist joint."""
import bpy, os, json, gzip, math
from mathutils import Vector as V, Matrix as M
HERE=os.path.dirname(os.path.abspath(__file__))+'/'
FING=['finger2','finger3','finger4','finger5']
def load():
    """points, uv, faces, joints and bone weights of the left hand and forearm, cut from the MakeHuman base mesh"""
    d=json.load(gzip.open(HERE+'base.json.gz','rt')); num=lambda m,f=lambda x:x:{int(k):f(v) for k,v in m.items()}
    return num(d['points'],V),num(d['uv'],tuple),d['faces'],{n:[V(a),V(b)] for n,(a,b) in d['joints'].items()},num(d['weights'])
def build():
    vs,uv,faces,J,own=load()
    ix=sorted({i for f,_ in faces for i in f}); m={i:k for k,i in enumerate(ix)}
    me=bpy.data.meshes.new('hand'); me.from_pydata([vs[i] for i in ix],[],[[m[i] for i in f] for f,_ in faces])
    l=me.uv_layers.new(name='UVMap'); n=0
    for _,t in faces:
        for c in t: l.data[n].uv=uv[c]; n+=1
    ob=bpy.data.objects.new('hand',me); bpy.context.collection.objects.link(ob)
    for p in me.polygons: p.use_smooth=True
    # the wrist is the root; the forearm hangs from it
    arm=bpy.data.armatures.new('rig'); ao=bpy.data.objects.new('rig',arm); bpy.context.collection.objects.link(ao)
    bpy.context.view_layer.objects.active=ao; bpy.ops.object.mode_set(mode='EDIT')
    par={'wrist.L':None,'lowerarm02.L':'wrist.L','lowerarm01.L':'lowerarm02.L','finger1-1.L':'wrist.L'}
    for k in range(1,5): par[f'metacarpal{k}.L']='wrist.L'; par[f'finger{k+1}-1.L']=f'metacarpal{k}.L'
    for d in range(1,6):
        for s in(2,3): par[f'finger{d}-{s}.L']=f'finger{d}-{s-1}.L'
    order=['wrist.L','lowerarm02.L','lowerarm01.L']+[f'metacarpal{k}.L' for k in range(1,5)]+[f'finger{d}-{s}.L' for d in range(1,6) for s in(1,2,3)]
    rest={}
    for n in order:
        a,b=J[n]
        if 'lowerarm' in n: a,b=b,a
        e=arm.edit_bones.new(n); e.head=a; e.tail=b
        if par[n]: e.parent=arm.edit_bones[par[n]]
        d=(b-a).normalized(); s=V((1,0,0))
        if n.startswith('finger'):
            f=n[6]; p=[J[f'finger{f}-{q}.L'] for q in(1,2,3)]; c=(p[0][1]-p[0][0]).cross(p[2][1]-p[2][0])
            s=c.normalized() if f=='1' or c.length>.12*(p[0][1]-p[0][0]).length*(p[2][1]-p[2][0]).length else V((1,0,0))
            if f!='1' and s.x<0: s=-s
        s=(s-d*s.dot(d)).normalized(); e.align_roll(s.cross(d)); rest[n]=(s,d)
    bpy.ops.object.mode_set(mode='OBJECT')
    for n in order:
        vg=ob.vertex_groups.new(name=n)
        for i,d in own.items():
            if n in d and i in m: vg.add([m[i]],d[n],'REPLACE')
    mod=ob.modifiers.new('rig','ARMATURE'); mod.object=ao; mod.use_deform_preserve_volume=True
    return ob,ao,dict(J=J,rest=rest,order=order,par=par)
def frame(s,d):
    d=d.normalized(); s=(s-d*s.dot(d)).normalized(); return M((s,d,s.cross(d))).transposed()
def pose(ao,I,fingers,thumb,lean=(0,0,0,0),cup=(0,0,0,0),spread=(0,0,0,0),conv=(0,0,0,0)):
    """fingers: MCP, PIP, DIP for index to little. thumb: ((dir),(dir),(dir),(hinge axis)).
    spread: degrees each straight finger leans to the little-finger side; lean: the same for the bent part."""
    R={'wrist.L':M.Identity(3)}
    def setb(n,s,d): a,b=I['rest'][n]; R[n]=frame(s,d)@frame(a,b).transposed()
    for n in('lowerarm02.L','lowerarm01.L'): setb(n,I['rest'][n][0],V((0,-1,-.04)))
    for k in range(4):
        n=f'metacarpal{k+1}.L'; R[n]=M.Rotation(math.radians(cup[k]),3,'X')
        a=cup[k]
        for s in range(3):
            a+=fingers[k][s]; q=math.radians(a); r=math.radians(spread[k])
            side=V((math.cos(r),-math.sin(r),0)); up=V((math.sin(r),math.cos(r),0))
            d=up*math.cos(q)+V((0,0,1))*math.sin(q)
            if s: # past the knuckle the finger may lean toward the thumb
                T=M.Rotation(math.radians(-lean[k]),3,'Z'); d=T@d; side=T@side
            T=M.Rotation(math.radians(conv[k]),3,'Y'); d=T@d; side=T@side   # bent fingers close up on each other
            setb(f'finger{k+2}-{s+1}.L',side,d)
    ax=V(thumb[3])
    for s in range(3): setb(f'finger1-{s+1}.L',ax,V(thumb[s]))
    pos={}
    for n in I['order']:
        h=I['J'][n][0] if 'lowerarm' not in n else I['J'][n][1]; p=I['par'][n]
        if p: ph=I['J'][p][0] if 'lowerarm' not in p else I['J'][p][1]; w=pos[p]+R[p]@(h-ph)
        else: w=h
        pos[n]=w; pb=ao.pose.bones[n]; rm=pb.bone.matrix_local.to_3x3()
        pb.matrix=M.Translation(w)@(R[n]@rm).to_4x4(); bpy.context.view_layer.update()
    return pos
