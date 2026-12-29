"""the 51 poses, one for every 2 % of true bend.  frame_pose(n), n = 1..51, returns the keyword arguments of pose().

share(n) = (n-1)/50.  In every finger MCP+PIP+DIP = open total + share * (fist total - open total), exactly.
n = 1 is the open hand, n = 51 the healthy fist.  n may be a fraction: the pose is a smooth function of it."""
import math
NP=51
def _spline(x,y):
    """natural cubic spline -> function"""
    n=len(x); h=[x[i+1]-x[i] for i in range(n-1)]; a=[[0.]*n for _ in x]; r=[0.]*n; a[0][0]=a[-1][-1]=1.
    for i in range(1,n-1): a[i][i-1],a[i][i],a[i][i+1]=h[i-1],2*(h[i-1]+h[i]),h[i]; r[i]=6*((y[i+1]-y[i])/h[i]-(y[i]-y[i-1])/h[i-1])
    for i in range(1,n):
        f=a[i][i-1]/a[i-1][i-1]; a[i][i-1]=0; a[i][i]-=f*a[i-1][i]; r[i]-=f*r[i-1]
    m=[0.]*n; m[-1]=r[-1]/a[-1][-1]
    for i in range(n-2,-1,-1): m[i]=(r[i]-a[i][i+1]*m[i+1])/a[i][i]
    def f(t):
        t=min(max(t,x[0]),x[-1]); i=max(j for j in range(n-1) if x[j]<=t); H=h[i]; A=(x[i+1]-t)/H; B=(t-x[i])/H
        return A*y[i]+B*y[i+1]+((A**3-A)*m[i]+(B**3-B)*m[i+1])*H*H/6
    return f
def _mono(x,y): return _spline(x,y)
OPEN=dict(fingers=((5,8,4),(6,9,4),(8,11,5),(9,13,6)),spread=(-6,-1,5,12),lean=(0,0,0,0),cup=(0,0,0,0),conv=(0,0,0,0))
RELAX=dict(fingers=((23,33,12),(26,36,13),(24,39,13),(21,37,15)),spread=(-3,-1,1,4),lean=(0,0,0,0),cup=(0,0,1.5,3),conv=(-1,-2.5,-4.5,-8))      # fingers: published resting means; the path passes within about a degree of them near n = 12 to 13
FIST=dict(fingers=((86,108,76),(90,110,78),(83,110,74),(73,104,72)),spread=(0,0,0,0),lean=(-4,0,3,6),cup=(0,0,5,10),conv=(4.5,0,-1.5,-3))
HALF=dict(spread=(-1,-1,-.5,-1),lean=(0,0,2,4),cup=(0,0,3,6),conv=(-4,-5.5,-7,-9))   # closing fingers aim at the scaphoid, then pack side by side
XF=(0.,.23,.52,1.)      # shares at which the side movements reach their keys
def share(n): return (n-1)/(NP-1.)
def total(k,n): o,f=sum(OPEN['fingers'][k]),sum(FIST['fingers'][k]); return o+share(n)*(f-o)
PIPL,DIPS=(.24,.24,.17,.10),(-.55,1.15)      # lead of the PIP; course of the DIP: late start, quick middle, slow end (S-curve against the PIP)
def _finger(k,r):
    """the PIP leads, the DIP follows it on an S-curve, and the MCP takes what is left of the total: it lags in the middle and completes the fist"""
    o,f=OPEN['fingers'][k],FIST['fingers'][k]; w=r*(1-r); p=o[1]+(f[1]-o[1])*(r+w*PIPL[k]); d=o[2]+(f[2]-o[2])*(r+w*(DIPS[0]+DIPS[1]*r)); return (sum(o)+r*(sum(f)-sum(o))-p-d,p,d)
# --- the thumb: a chain of real joints ---------------------------------------------------------------------------------
# saddle joint: the metacarpal swings about one axis from the open hand to the fist and turns about its own length in step with the swing.
# MP and IP: pure hinges about one axis fixed to the bones (it is carried along by the metacarpal and never moves against it).
THUMB=dict(open=(-.60,.76,.28),hinge=(0.5357, 0.63, -0.5622),fist=(-.2500,.7692,.5880),fisthinge=(.1526,.6311,-.7606))      # metacarpal and hinge axis, open and fist
XT=(0.,.23,.60,.86,1.); TA=(0.,.2,.45,.63,1.); TMP=(3.,8.,16.,24.,45.); XI=(0.,.18,.38,.50,.60,.86,1.); TIP=(-15.,-12.,-6.,0.,8.,42.,88.); XW=(0.,.18,.50,.80,1.); TW=(30.,27.,14.,3.,0.); LIFT=(-4.,.40); ACROSS=(0.,(0.,1.,0.),.50)      # share; part of the swing done; MP; IP (degrees)
def _u(a): l=math.sqrt(sum(x*x for x in a)); return tuple(x/l for x in a)
def _x(a,b): return (a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])
def _d(a,b): return sum(x*y for x,y in zip(a,b))
def _r(k,a,v): c,s=math.cos(a),math.sin(a); w=_x(k,v); e=_d(k,v)*(1-c); return tuple(v[i]*c+w[i]*s+k[i]*e for i in range(3))
def _perp(s,d): e=_d(s,d); return _u(tuple(a-e*b for a,b in zip(s,d)))
_d0,_d1=_u(THUMB['open']),_u(THUMB['fist']); _s0,_s1=_perp(THUMB['hinge'],_d0),_perp(THUMB['fisthinge'],_d1); _k=_u(_x(_d0,_d1)); _sw=math.acos(_d(_d0,_d1)); _q=_r(_k,_sw,_s0); _tw=math.atan2(_d(_x(_q,_s1),_d1),_d(_q,_s1))
_W=_mono(XW,TW); _A,_M,_I=_mono(XT,TA),_mono(XT,TMP),_mono(XI,TIP)
# the thumb's track: for each of the 51 poses the part of the saddle joint's swing done, its lift toward the viewer, the turn beside the swing's own, MP and IP (degrees).
# It follows how a real thumb travels while a hand closes, matched by the bend of the index finger.
TRK=((0.000,0.00,28.00,3.00,-27.64),(0.010,0.25,27.51,2.26,-23.24),(0.024,0.42,27.08,1.94,-19.03),(0.042,0.52,26.70,2.02,-15.05),(0.064,0.55,26.38,2.42,-11.35),(0.090,0.52,26.13,3.09,-7.97),(0.119,0.44,25.92,4.00,-4.93),(0.150,0.32,25.76,5.09,-2.24),(0.182,0.17,25.62,6.31,0.09),(0.213,0.02,25.49,7.58,2.04),(0.243,-0.13,25.34,8.76,3.63),(0.269,-0.25,25.15,9.77,4.84),(0.291,-0.32,24.91,10.53,5.71),(0.307,-0.36,24.60,11.04,6.26),(0.319,-0.35,24.22,11.35,6.54),(0.326,-0.31,23.76,11.52,6.61),(0.330,-0.25,23.24,11.65,6.54),(0.331,-0.19,22.65,11.79,6.38),(0.330,-0.12,22.00,11.99,6.20),(0.329,-0.06,21.28,12.27,6.06),(0.329,-0.01,20.50,12.64,6.00),(0.331,0.03,19.67,13.09,6.07),(0.335,0.06,18.78,13.61,6.29),(0.343,0.07,17.84,14.17,6.66),(0.354,0.07,16.84,14.72,7.15),(0.370,0.06,15.78,15.25,7.77),(0.390,0.06,14.67,15.74,8.49),(0.414,0.06,13.51,16.20,9.33),(0.443,0.07,12.32,16.64,10.33),(0.477,0.12,11.10,17.12,11.53),(0.515,0.20,9.88,17.69,12.99),(0.558,0.32,8.69,18.39,14.77),(0.604,0.50,7.56,19.28,16.88),(0.654,0.71,6.53,20.38,19.33),(0.704,0.94,5.66,21.65,22.06),(0.754,1.16,5.00,23.01,24.96),(0.802,1.34,4.61,24.32,27.93),(0.846,1.45,4.51,25.47,30.86),(0.884,1.50,4.69,26.44,33.74),(0.916,1.51,5.07,27.24,36.59),(0.943,1.52,5.55,27.97,39.51),(0.963,1.55,5.98,28.73,42.61),(0.978,1.63,6.24,29.65,46.01),(0.989,1.75,6.22,30.80,49.80),(0.996,1.89,5.89,32.25,54.04),(1.000,2.01,5.23,33.99,58.75),(1.002,2.05,4.31,35.97,63.91),(1.002,1.94,3.22,38.11,69.49),(1.002,1.60,2.08,40.35,75.40),(1.001,0.97,0.99,42.65,81.58),(1.000,0.00,0.00,45.00,88.00))
def _tr(r,k): x=min(max(r,0.),1.)*(NP-1); i=min(int(x+1e-9),NP-2); f=x-i; return TRK[i][k]*(1-f)+TRK[i+1][k]*f
def _lift(r): t=max(0.,(r-LIFT[1])/(1-LIFT[1])); return LIFT[0]*16*t*t*(1-t)**2      # the saddle joint lifts the thumb a little clear of the fingers while it crosses, then lets it down on them
def _across(r): t=max(0.,(r-ACROSS[2])/(1-ACROSS[2])); return ACROSS[0]*t*t*(2-t)      # while the outer joints fold, the saddle joint goes on carrying the metacarpal across the front of the palm
def _saddle(r):
    a=_tr(r,0); d=_r(_k,a*_sw,_d0); s=_r(d,a*_tw+math.radians(_tr(r,2)),_r(_k,a*_sw,_s0))
    for k,f in ((_u(ACROSS[1]),math.radians(_across(r))),((1.,0.,0.),math.radians(_tr(r,1)))): d,s=_r(k,f,d),_r(k,f,s)
    return d,s
def thumb_angles(r):
    """swing: angle between the metacarpal and its open position; turn: about its own length; forward, across: tilt of the metacarpal toward the viewer and toward the little finger, from the open hand"""
    d,s=_saddle(r); sw=math.acos(min(1.,_d(_d0,d))); q=_r(_u(_x(_d0,d)),sw,_s0) if sw>1e-6 else _s0; g=math.degrees
    return dict(swing=g(sw),turn=g(math.atan2(_d(_x(q,s),d),_d(q,s))),forward=g(math.asin(d[2])-math.asin(_d0[2])),across=g(math.atan2(d[0],d[1])-math.atan2(_d0[0],_d0[1])),MP=_tr(r,3),IP=_tr(r,4))
def _thumb(r):
    d,s=_saddle(r); p=_r(s,math.radians(_tr(r,3)),d); return (d,p,_r(s,math.radians(_tr(r,4)),p),s)
OPEN['thumb'],RELAX['thumb'],FIST['thumb']=_thumb(0.),_thumb(.23),_thumb(1.)
_S={w:[_spline(XF,[K[w][k] for K in(OPEN,RELAX,HALF,FIST)]) for k in range(4)] for w in('spread','lean','cup','conv')}
def frame_pose(n):
    r=min(max(share(n),0.),1.); P={'fingers':tuple(_finger(k,r) for k in range(4)),'thumb':_thumb(r)}
    for w in _S: P[w]=tuple(g(r) for g in _S[w])
    return P
