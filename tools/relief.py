"""Offline terrain generator. Run python tools/relief.py with Node >=22, numpy, Pillow, scipy.
Reads original digitised survey vectors, never the parchment or any satellite data."""
import json,subprocess
from pathlib import Path
import zlib,base64
import numpy as np
from PIL import Image,ImageDraw
from scipy import ndimage as ndi

root=Path(__file__).resolve().parents[1]
data=json.loads(subprocess.check_output(['node','--input-type=module','-e',"import * as p from './src/hydrography.ts'; console.log(JSON.stringify(p))"],cwd=root))
r=np.random.default_rng(42)
# one relief sample per map pixel and bilinear interpolation at runtime
H,W=985,1536
v,u=np.mgrid[0:H,0:W].astype('f')
def smooth(x,a,b):
    f=np.clip((x-a)/(b-a),0,1)
    return f*f*(3-2*f)
def noise(s,x=u,y=v):
    q=r.normal(0,.64,(int(H/s)+50,int(W/s)+50)).astype('f')
    return ndi.map_coordinates(q,[y/s,x/s],order=1,mode='reflect')
def distance(points):
    im=Image.new('L',(W,H))
    ImageDraw.Draw(im).line(points,255)
    return ndi.distance_transform_edt(np.asarray(im)==0).astype('f')
def g(x,z,rx,rz):
    return np.exp(-((u-x)/rx)**2-((v-z)/rz)**2)
def vectorShape(routes,polygons=[]):
    h=np.full((H,W),-999,dtype='f')
    for route in routes:
        for a,b in zip(route,route[1:]):
            for f in (0,.25,.5,.75):
                x,y,z=[aa+f*(bb-aa) for aa,bb in zip(a,b)]
                if 0<=round(y)<H and 0<=round(x)<W:h[round(y),round(x)] = z
    for route in polygons:
        im=Image.new('L',(W,H))
        ImageDraw.Draw(im).polygon([(round(x),round(y)) for x,y,z in route],255)
        h[np.asarray(im)>0]=route[0][2]
    d,idx=ndi.distance_transform_edt(h==-999,return_indices=True)
    return d.astype('f')*8.5,h[tuple(idx)]
dr,hr=vectorShape(data['tracks'])
dw,hw=vectorShape(data['rivers'],data['shores'])
dw_=ndi.gaussian_filter(dw,1.3)
dr_=ndi.gaussian_filter(dr,1.2)
# Deposit broad terrain around the main tectonic folds. Glacier hollows and
# drainage channels are incised later, before constraining the road grades.
U=u+noise(86)*32+noise(21)*6
V=v+noise(74)*37+noise(18)*5
def ridge(points,radius):
    dx=ndi.map_coordinates(distance(points),[V,U],order=1,mode='nearest')
    return np.maximum(0,1-dx/radius)**1.5
s=ridge([(266,735),(387,552),(473,595),(550,749),(634,816),(708,956)],239)
s=np.maximum(s,ridge([(336,975),(292,918),(356,932),(512,766),(632,697),(660,799)],172))
s=np.maximum(s,ridge([(654,916),(780,874),(865,956),(900,972)],170)*.72)
n=ridge([(69,117),(94,34),(303,130),(435,44),(503,9),(642,32),(787,14),(964,61),(1039,64),(1272,86),(1450,112),(1535,30)],243)
f=ridge([(929,277),(928,341),(995,362),(1063,273),(1118,416)],132)
e=ridge([(1334,980),(1454,896),(1533,678)],210)
w=ridge([(23,205),(48,482),(57,663)],98)
envelope=np.maximum.reduce([s*851,n*800,e*509,w*403,f*376,g(1036,84,108,119)*863,g(690,869,112,131)*1001,g(414,581,62,90)*613])
plate=22+113*smooth(u,1300,539)+56*smooth(u,690,39)+101*g(983,401,144,140)+84*g(272,531,122,147)+95*g(563,709,220,263)
plate-=52*g(424,757,127,81)
detail=np.zeros_like(u)
band=1
for d in [116,57,25,11,5,2.4,1.6]:
    # Weighted ridged multifractal. High-amplitude detail is concentrated on summits.
    n=noise(d,U,V)
    ridgeValue=1-np.minimum(1,np.abs(n*.93))
    detail+=(ridgeValue*ridgeValue-.38)*d**.8*band
    band=np.minimum(1.38,ridgeValue*1.72)
A=np.minimum(1,(np.maximum(0,dr_-35)+np.maximum(0,dw_-50))/640)
h=plate+envelope*(.89+detail*.0103)+detail*1.25+noise(182)*46
h=np.maximum(h,9+plate*.61+envelope*.34+detail*.56)
# Smoothly isolated hollows around water. Smaller strength on far shores
# allows steep faces to meet a river without levelling the whole massif.
h=np.where(dw_<1200,np.maximum(h,ndi.gaussian_filter(hw,25)+11-dw_*.215),h)
h=np.where(dr_<460,np.maximum(h,ndi.gaussian_filter(hr,20)-dr_*.46),h)
for d,sigma in [(1060,31),(590,19),(220,9),(95,4),(43,2)]:
    w=(1-smooth(dr_,d*.1,d))*.61
    target=ndi.gaussian_filter(hr,sigma)+dr_*(.07+.22*np.minimum(1,h/550))
    h=h*(1-w)+w*target
    w=(1-smooth(dw_,d*.21,d))*.72
    target=ndi.gaussian_filter(hw,sigma)+dw_*(.11+.47*np.minimum(1,h/530))
    h=h*(1-w)+w*target
for x,z,rad,y,spread in data['terraces']:
    d=np.hypot(u-x,v-z)*8.5
    h+=(y-h)*(1-smooth(d,rad,rad+spread*1.4))
# Base of the bluff. Final cliffs are sculpted at metre scale in land.ts.
d=np.hypot(u-1095,v-501)*8.5
h+=(28+detail*.42-h)*(1-smooth(d,182,302))
# Stamp the old roads and shore shelves. Final close-range ruts, shore
# irregularities, bank incision and stone detail are added at runtime.
wa=1-smooth(dr_,6,56)
wa*=smooth(dw_,13,33)
h+=(ndi.gaussian_filter(hr,.72)-h)*wa
wb=1-smooth(dw_,7,48)
h+=(ndi.gaussian_filter(hw,.70)+.14*dw_-h)*wb
h+=noise(1.8)*np.minimum(.84,np.minimum(dw_,dr_)*.009)
# Quantize in 5 cm steps (delta-coding helps the static bundle).
assert h.min()>=-100 and h.max()<3176
a=np.round((h+100)*20).astype('<u2')
d=a.ravel().copy()
d[1:]=np.diff(a.ravel())
raw=zlib.compress(d.tobytes(),9)
(root/'src'/'elevations.ts').write_text('// Generated by tools/relief.py. zlib(delta(unsigned int16 with +100m bias and 5cm units)).\nexport const relief = "'+base64.b64encode(raw).decode()+'"\n')
print(f'Elevation range {h.min():.1f}–{h.max():.1f} m, packed {len(raw)} bytes.')
