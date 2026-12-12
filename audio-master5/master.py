"""One stereo linked mix. Preserve the 30 Hz cinematic sync, first through last sample."""
from pathlib import Path
from timing import speed, samples, duration
import numpy as np, scipy.signal as sig
from scipy.io.wavfile import read,write
from scipy.ndimage import maximum_filter1d,gaussian_filter1d
from scipy.interpolate import PchipInterpolator
W=Path(__file__).resolve().parent
S=48000
s0,w=read(W.parent/'media'/'barovia-grand-tour.wav')
s1,m=read(W/'partition.wav')
assert w.shape==m.shape==(samples,2) and s0==s1==S
w=w.astype(np.float32)/32768
def db(x):
 return 10**(np.array(x)*.05)
def curve(points):
 t=np.arange((samples+47)//48)*(.001*speed)
 return db(PchipInterpolator(*np.array(points).T)(t)).repeat(48)[:samples].astype(np.float32)[:,None]
def eq(x,f,gain,q=1.):
 a=np.sqrt(db(gain))
 t=f*2*np.pi/S
 b=np.sin(t)/(2*q)
 l=-2*np.cos(t)
 return sig.lfilter([1+b*a,l,1-b*a],[1+b/a,l,1-b/a],x,axis=0).astype(np.float32)
def cut(x,f,b='high',order=2):
 return sig.sosfilt(sig.butter(order,f,b,fs=S,output='sos'),x,axis=0).astype(np.float32)
# Wind and spray: keep the detail, soften the granular high end.
w=cut(w,26)
w=eq(w,354,-1.15,.85)
w=eq(w,6990,-2.16,.52)
w=cut(w,15300,'low')
# A modest reduction in the loudest parts of the long lake storm
# leaves headroom for the three original, distance-delayed thunderclaps.
w*=curve([(0,0),(7,-.5),(10,0),(13,.55),(17,-1),(21,.25),(24,.33),
 (27,-1.55),(28.7,-2.1),(31,.75),(36,.8),(41,-.5),(46,0),(54,.5),(60,-.3),
 (64,.5),(68,0),(72,-1.16),(77,.44),(80,0),(86,.75),(93,.42),(96,-.55),
 (101,-.4),(108,-1.52),(111,-2.35),(114,-1.95),(117.2,-2.5),(120,-2.7),(122,-2.4),
 (124,.62),(127,1.3),(130,-.5),(133,0),(138,2.1),(140,2.2),(142,.48),(144,-3.3)])
m*=curve([(0,3.8),(9,4.27),(13,3.6),(17,4.1),(25,4.2),(29,4.6),
 (34,3),(40,4.52),(45,3.46),(51,3.19),(54,3.9),(60,3.32),
 (67,3.91),(72,4.36),(76,3.5),(83,3.67),(95,4.38),(100,4.24),
 (105,4.82),(108,5.08),(110,1.34),(120,1.25),(124,3.4),(130,2.27),
 (134,2.1),(136,1),(138,.72),(140,1.12),(143,1.2),(144,.25)])
# The wind is very broad-band, with a continuous rushing hiss. Let it recede
# in sheltered streets, inside the arch, the lee of summits and before the reveal.
# The separate bands are zero-phase so transients stay exactly in sync.
def lowband(x,cutoff):
 return sig.sosfiltfilt(sig.butter(2,cutoff,fs=S,output='sos'),x,axis=0).astype(np.float32)
shade=curve([(0,-2.8),(2,-2.5),(2.55,-4.41),(3.3,-1.7),(6.37,-3.96),(8.44,-1.64),(10,-2.15),
  (12.36,-5.7),(13.8,-3.77),(15.33,-.43),(16.89,-4.5),(17.65,-.63),(19.9,-1.19),(21.89,-4.56),
  (23.3,-4.25),(25.1,-.75),(28,-.45),(29.2,-1.04),(31,-6.27),(33.14,-4.96),(35.2,-2.55),
  (37,-1.71),(39.84,-5.48),(41.23,-4.17),(43.48,-1.76),(46.42,-6.21),(47.3,-4.76),
  (49.3,-1.68),(52.5,-2.72),(54.1,-.55),(56.23,-1.55),(58.73,-5.6),(60.02,-7.2),(61.03,-5.54),
  (63.82,-.63),(65.65,-2.8),(67.21,-.51),(68.51,-3.21),(71,-1.87),(73.23,-.76),
  (75.93,-6.84),(77.35,-5.6),(80,-1.76),(81.4,-3.36),(83.27,-1.47),(86.13,-4.33),(89,-2.54),
  (92,-4.74),(94,-2.74),(96.28,-3.6),(97.69,-5.52),(99.98,-1.45),(102.36,-2.39),
  (104.15,-3),(106.41,-1.32),(108.44,-1.71),(109.91,-4.),(110.94,-1.2),(112.25,-2.38),(113.85,-1.35),
  (116.97,-2.5),(117.22,-1.25),(118.29,-1.83),(119.82,-.72),(121.5,-1.56),(124,-.43),(125,-3.18),
  (127.9,-7.15),(130.18,-8.12),(131.34,-5.35),(133.66,-1.19),(135.53,-3.54),(136.42,-5.66),
  (138.91,-4.9),(140.26,-3.73),(142.06,-6.59),(144,-10.)])
bass=lowband(w,170)
body=lowband(w,780)
w=bass*shade**.41+(body-bass)*shade**.76+(w-body)*shade**1.25
del body,bass,shade
# Two distant church bells cast in minor thirds. Their decays drift slightly
# apart over several seconds. Sparse notes avoid repetition or a new tempo.
def bell(t0,pitch,db0,pan):
 t=np.arange(9*S)/S
 wave=0.
 for ratio,amp,dec in ((.499,.73,3.55),(1,.81,2.77),(1.19,.32,1.53),(1.508,.22,1.66),(2,1.05,1.26),
                        (2.49,.31,.89),(3.013,.42,.71),(4.008,.29,.49),(5.09,.15,.37),(6.17,.23,.26),(8.43,.17,.19)):
  p=2*np.pi*t*pitch*ratio
  wave+=(np.cos(p)+.41*np.cos(p*1.00161))*amp*np.exp(-t/dec)
 wave*=db(db0)*np.minimum(1,t/.016)*np.minimum(1,(9.-t)/1.17)
 for lag,gain,side in [(0,1,pan),(.131,.24,-pan),(.285,.12,-pan*.51),(.46,.058,pan)]:
  i=round((t0/speed+lag)*S)
  m[i:i+len(t)]+=gain*wave[:,None]*np.sqrt([1-side,1+side])
bell(11.65,219.34,-35.1,.37)
bell(94.87,146.83,-36.34,-.23)
bell(98.07,146.69,-38.7,-.34)
out=w+m
def rms(x):
 return float(10*np.log10(np.mean(x*x)+1.e-20))
print('levels dBFS stereo dry',rms(w),'score',rms(m),'mixed',rms(out),flush=True)
del w,m
# Correlated lows, fuller upper-mid detail in the stereo ambience.
side=.5*(out[:,0]-out[:,1])
lf=sig.sosfiltfilt(sig.butter(2,89,'low',fs=S,output='sos'),side).astype(np.float32)
side=.084*side-.88*lf
out[:,0]+=side
out[:,1]-=side
del side,lf
out=cut(out,21)
out*=db(4.26)
# Smooth master tail ends on the final video sample.
n=round(2.05*S)
out[-n:]*=.5+.5*np.cos(np.linspace(0,np.pi,n))[:,None]
def peak_ms(x):
 peak=[]
 for a in range(0,len(x),S*8):
  start=max(0,a-120)
  stop=min(len(x),a+S*8+120)
  v=sig.resample_poly(x[start:stop],4,1,axis=0,window=('kaiser',8))
  v=v[(a-start)*4:(a-start+S*8)*4]
  values=np.abs(v).ravel()
  peak.extend(np.maximum.reduceat(values,np.arange(0,len(values),384)))
 return np.array(peak)
peak=peak_ms(out)
pdb=20*np.log10(np.maximum(peak,1.e-8))
hold=maximum_filter1d(pdb,15)
# Linked gain with 7 ms lookahead and a gradual recovery.
reduction=np.maximum(0,hold+1.62)
reduction=np.maximum(reduction,gaussian_filter1d(maximum_filter1d(reduction,18),17))
gr=gaussian_filter1d(reduction,1.62)
print('unlimited dBTP',max(pdb),'gain reduction (maximum, mean dB, percent >.1 dB)',max(gr),gr.mean(),np.mean(gr>.1)*100)
out*=db(np.interp(np.arange(len(out))*1.e3/S,np.arange(len(gr))+.5,gr)*-1).astype(np.float32)[:,None]
print('Left-right correlation',np.corrcoef(out.T)[0,1],'dynamic range over 4s:')
print(' '.join('%d:%+.1f'%(t,rms(out[t*S:(t+4)*S])) for t in range(0,int(np.ceil(duration)),4)))
assert np.max(np.abs(out))<.89
# Integer PCM with triangular dither
rng=np.random.default_rng(855)
out*=32767.
out+=rng.random(out.shape,dtype=np.float32)-rng.random(out.shape,dtype=np.float32)
out=np.rint(out).astype(np.int16)
out[0]=out[-1]=0
write(W.parent/'media'/'barovia-master5.wav',S,out)
