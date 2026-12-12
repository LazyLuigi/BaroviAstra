"""A bespoke score for the second half of a day in Barovia.
All instruments + impulse responses are synthesized here. Cues use authored seconds. Divide cue times and sustained note lengths by the flight speed while keeping pitches and reverb in real time.
The weather and local spatial audio are left in the original stereo file.
"""
from pathlib import Path
import numpy as np, scipy.signal as sig
from scipy.io.wavfile import write
from scipy.interpolate import CubicSpline
from time import perf_counter
from timing import speed, samples, peals
t0=perf_counter()
W=Path(__file__).resolve().parent
S=24000
length=(samples+1)//2
rng=np.random.default_rng(128747)
rand=rng.random
tau=2*np.pi
def sl(n):
 return np.arange(n)/S
def freq(key):
 return 440*2**((key-69)/12)
def unit(x):
 return x/np.sqrt(np.mean(x*x)+1.e-20)
def soft(x):
 x=np.clip(x,0,1)
 return x*x*(3-2*x)
def neq(x,f,b='band',order=2):
 return sig.sosfilt(sig.butter(order,f,b,fs=S,output='sos'),x,axis=0)
def air(n,lo,hi):
 return unit(neq(rng.normal(size=n),(lo,hi)))
def drift(t,hz):
 step=1/hz
 x=np.arange(-step,t[-1]+step*2,step)
 return CubicSpline(x,rng.normal(size=len(x)))(t)
def stereo(x,pan):
 return x[:,None]*np.sqrt([1-pan,1+pan])
bow,voice,keys,airfx=(np.zeros((length,2),np.float32) for i in range(4))
def put(stem,start,x,db,pan=0):
 if x.ndim==1:x=stereo(x,pan)
 x=x*10**(db*.05)
 a=int(round(start*S/speed));b=min(a+len(x),len(stem))
 if b>a:stem[max(0,a):b]+=x[max(0,-a):b-a]
def table(ph,amplitudes):
 # Real Fourier series with a bandlimited upper cutoff per note.
 bins=np.zeros(2049,dtype=complex)
 bins[1:len(ph)+1]=amplitudes*np.exp(1j*ph)
 return unit(np.fft.irfft(bins))
def sample(w,p):
 ids=p.astype(np.int32)
 x=w[ids&4095]
 return x+(w[(ids+1)&4095]-x)*(p-ids)
def bell(f,m,w):
 return np.exp(-.5*((f-m)/w)**2)
def sustain(start,end,key,db,pan,att,rel,sw=0,kind='bow',port=0,lead=0):
 n=int(round((end-start)*S/speed))
 tone=freq(key)
 num={'bow':3,'bass':2,'choir':5,'solo':1}[kind]
 pan*=.87
 vocal=kind=='choir'
 basso=kind=='bass'
 solo=kind=='solo'
 t=sl(n)
 bus=np.zeros((n,2))
 for j in range(num):
  ap=pan+(.0 if solo else ((j+.5)/num-.5)*(.61 if vocal else .42))
  u=soft((t-rand()*.13)/(att*(.97+.16*rand())))
  e=soft((t[-1]-t)/(rel*(.86+.25*rand())))
  swell=sw*(t/t[-1]-.5)*2
  amp=u*e*10**(swell/20)
  amp*=np.clip(1+.085*drift(t,1.66)+.024*drift(t,9),.43,1.39)
  offset=rng.normal()*(2.5 if solo else 5.2)
  vib=4.5+rand()*1.04
  wander=drift(t,.92)
  cents=offset+(4.5 if vocal else 2.8)*wander
  cents-=port*100*(1-soft(t/(max(att,.1)*1.45)))
  cents-=lead*(1-soft(t/.25))
  cents+=(16 if solo else 8.5 if vocal else 4 if not basso else 1.7)*np.sin(tau*vib*t+.43*drift(t,2.1)+tau*rand())*soft(t/.67)
  f0=tone*2**(cents/1200)
  p=(np.cumsum(f0)+rand()*S)*4096/S
  h=np.arange(1,min(79,int(8300/tone))+1.)
  hz=h*tone*(1+.035*rng.normal())
  noise=np.exp(.211*rng.normal(size=h.shape))
  if vocal:
   # U to open O and hints of A during the strongest phrase.
   a=noise/h**1.25*(.19+bell(hz,375,130)*1.7+bell(hz,772,136)*1.2+
              .8*bell(hz,2290,185)+.27*bell(hz,3062,195))
   b=noise/h**1.15*(.21+bell(hz,614,150)*2.1+bell(hz,1065,135)*1.56+
              1.28*bell(hz,2590,200)+.58*bell(hz,3220,217))
   ph=3.12*h+.45*rng.normal(size=h.shape)
   breath=air(n,850,3180)*.021
  else:
   # Bridge, arch and cavity resonances. Bow pressure exposes upper partials.
   body=.54+.76*bell(hz,104,39)+1.15*bell(hz,185,54)+.63*bell(hz,383,83)+.39*bell(hz,650,257)+.93*bell(hz,1742,319)
   if basso:body=.64+.88*bell(hz,70,50)+.53*bell(hz,143,54)
   a=noise/h**1.06*body*np.exp(-hz/(725 if basso else 1228))
   b=noise/h**.88*body*np.exp(-hz/(1310 if basso else 2610))
   ph=np.pi*h+.32*rng.normal(size=h.shape)
   breath=air(n,1090,4230)*(.018+.072*np.exp(-t/.21))
  va=sample(table(ph,a),p)
  vb=sample(table(ph,b),p)
  blend=np.clip(.24+.09*drift(t,1)+.46*u*e+.20*swell/4,.04,.995)
  y=amp*(va+blend*(vb-va)+breath)
  bus+=stereo(y,ap)
 # Match the section's level against its own envelope to preserve swells.
 bus=unit(bus)*np.sqrt(np.mean(amp*amp))
 put(voice if vocal else bow,start,bus,db)
def cello(start,end,key,db,att=.52,rel=1.03,slide=.15,pan=-.16):
 sustain(start,end,key,db,pan,att,rel,1.3,'solo',slide,5)
def bass(start,end,key,db=-38,att=.9,rel=1.1,sw=0):
 sustain(start,end,key,db,.04,att,rel,sw,'bass')
def chord(start,end,pitches,db=-42,att=1.7,rel=1.4,sw=0):
 for j,key in enumerate(pitches):
  sustain(start+.09*j,end-.034*j,key,db-j*.8,[.23,-.33,.02,.37][j],att,rel,sw)
def voices(start,end,pitches,db=-43,att=1.6,rel=1.3,sw=0):
 for j,key in enumerate(pitches):
  sustain(start+.14*j,end-.018*j,key,db-.86*j,[-.11,.16,-.32][j],att,rel,sw,'choir')
def felt(start,key,db,pan=0,decay=1.8):
 n=round(S*6.4);t=sl(n)
 x=0
 for j,weight in enumerate([1,.6]):
  base=freq(key)*(1+.0017*j)
  for i,q in enumerate([1,.432,.19,.175,.064,.08,.046,.017,.041,.013],1):
   f=base*i*np.sqrt(1+.000148*i*i)
   x+=weight*q*np.sin(tau*f*t+.22*rand())*np.exp(-t*(1+.23*i+.053*i*i)/decay)
 # Slight hammer thump and contact.
 x+=.08*air(n,420,2900)*np.exp(-t/.039)
 x*=soft(t/.011)*soft((t[-1]-t)/.43)
 put(keys,start,x,db,pan)
def strike(start,db,d=1.3,center=54):
 t=sl(round(S*3.8))
 p=tau*(center*t+3.26*(1-np.exp(-21*t))+.57*(1-np.exp(-9*t)))
 weight=soft(t/.031)*np.exp(-t*3.3/d)
 up=amp=weight*(np.sin(p)+.39*np.sin(1.47*p+.1)+.23*np.sin(1.94*p))
 hit=air(len(t),33,136)*.68*soft(t/.009)*np.exp(-t*4.44/d)
 skin=air(len(t),145,433)*.28*soft(t/.01)*np.exp(-t*10.4/d)
 put(airfx,start,up+hit+skin,db)
def passing(when,d,db,side,lo=96,hi=1100):
 # One asymmetric near-field movement, corresponding to a close pass.
 d/=speed
 t=sl(round(d*S))-.46*d
 u=t/d
 x=air(len(t),lo,hi)
 y=air(len(t),50,142)
 z=air(len(t),1780,4700)
 x=(x+.21*z)*np.exp(-72*u*u)+1.5*y*np.exp(-33*u*u)
 x*=soft(t/.09+5)*soft((t[-1]-t)/.12)
 sweep=side*np.tanh(u*9)
 put(airfx,when-.46*d*speed,x[:,None]*np.sqrt(np.column_stack([1-sweep,1+sweep])),db)
# Through the gate. First three notes are recalled in slower motion at the end.
bass(.07,10.7,38,-36,.63,2.1)
chord(.25,9.3,[45,53],-40,1.9,1.7,1.8)
felt(2.92,69,-32,-.21)
felt(5.43,65,-34,.16)
felt(6.91,64,-34,.08)
passing(2.41,1.03,-35,-.73)
passing(5.45,.87,-36,.55)
voices(6.7,14.4,[57,62],-42,2.7,2.6,.6)
bass(9.26,16.75,34,-37,.93,1.78)
chord(10.3,16.5,[41,50],-41,1.6,1.6)
passing(12.32,.81,-37,-.61)
passing(16.94,1.56,-31,.61,70,535)
strike(17.31,-30,1,55)
chord(16.94,23.2,[45,53,60],-41,2,1.9,1.1)
cello(18.14,21.51,57,-36)
cello(20.8,23.95,53,-36,.51,1.41,.4)
bass(21.3,28.6,38,-37,1.38,1.53,1.9)
cello(23.01,27.56,52,-36,.65,1.45,.61)
chord(23.74,30,[45,50],-39,2.08,1.72,2)
passing(27.5,2,-33,.51)
# Open field, lost knights, sunken village. Leave gaps for the creaking mill.
felt(29.59,62,-34,.3)
felt(31.67,57,-32,-.21)
bass(32.65,38,33,-39,1.48,1.47)
chord(33.54,39.82,[45,52,55],-43,1.3,1.92)
passing(34.15,1,-37,-.59)
bass(37,44.47,34,-37,1.33,1.73)
chord(38,44.78,[41,50,53],-41,1.29,1.84)
voices(38.85,44.08,[58,65],-39.5,1.8,1.98)
strike(41.47,-33,1.4,58.27)
felt(44.11,65,-36,.26)
felt(45.65,64,-36,.13)
chord(43.1,49.57,[45,51],-41,2.7,1.27,1.2)
passing(46.43,.88,-38,.69)
# The mountains. Slow unresolved fifths with widely spaced skin-drum resonances.
bass(47.65,56.26,38,-34,1.8,1.48,1.2)
chord(48,55.25,[45,50,57],-39,1.8,1.29,2.4)
strike(49.5,-32,1.65,49)
strike(52.22,-30,1.8,55)
passing(54.03,1.43,-31,-.62,65,521)
strike(54.22,-27,1.52,49)
strike(55.84,-34,.95,55)
chord(54,58.94,[46,53],-39,1.6,1.16)
bass(55.24,62.12,34,-37,1.26,1.91)
voices(56.64,62.52,[50,57,65],-39,2.2,1.43,.4)
felt(59.45,69,-35,.18)
strike(60.04,-30,1.8,58.27)
bass(61.6,67.26,33,-37,1.5,1.44,.7)
chord(61.2,68.72,[45,52,58],-42,1.67,1.67)
strike(63.62,-30,1.2,55)
passing(66.87,1.71,-31,.73,59,790)
strike(67.16,-29,1.14,55)
# Brief clear weather above Luna; answer the opening, then disperse.
bass(67.45,74.71,38,-38,1.44,2.03)
chord(67.48,74.53,[45,53,64],-42,1.68,1.88)
cello(68.48,71.89,57,-36)
cello(71.1,73.64,55,-36,.35,.76,.41)
cello(73.15,76.94,53,-37,.35,1.86,.28)
passing(73,1.21,-35,-.45)
felt(76.4,62,-35,-.2)
felt(77.73,57,-36,.3)
bass(77.2,82.6,31,-37,1.44,1.68)
chord(78.1,83.8,[43,50,58],-42,1.23,1.62)
passing(80.07,1.35,-35,.61)
strike(80.63,-32,1.55,49)
chord(82.36,88.62,[41,48,57],-42,1.6,2.32)
felt(85.66,65,-36,-.21)
felt(86.67,69,-37,.24)
# Abbey, island and distant thunder. Leave the first strikes unobstructed.
bass(87.44,93.62,34,-38,1.52,1.68)
chord(88.15,94.47,[41,50,57],-42,1.7,2)
voices(90.03,99.04,[50,57,65],-40.5,2.34,2,1.8)
chord(93.17,100.28,[38,45,53],-40,1.89,2.31)
felt(96.32,62,-35,.3)
felt(99.04,57,-34,-.24)
bass(100.14,107.93,33,-36,1.77,2.48,2)
chord(99.61,107.98,[45,52,58],-40,2.13,1.38,1.61)
passing(102.26,1.71,-35,.55)
strike(103.3,-29,1.85,55)
voices(103.13,109.87,[57,64],-41,2.67,1.32,1.66)
passing(108.6,1.28,-33,-.77,83,672)
# Delayed rolls follow the measured peals, not the flashes.
for flash,delay in peals:
 strike(flash+(delay+.053)*speed,-29,1.43,42)
# Baratok. The last note of the lament lies suspended above the clearing.
chord(121.71,127.77,[38,45,52],-38,1.7,1.13)
voices(122.7,128,[57,62],-40,1.75,1.82)
strike(123.63,-31,1.53,49)
passing(124.19,1.36,-32,.68,90,736)
felt(126.86,69,-32,-.2)
felt(129.3,65,-34,.22)
felt(130.84,64,-35,.25)
# Ravenloft. Approach, reveal, orbit and release.
bass(130.47,135.88,33,-35,1.65,1.26,2)
chord(131.09,136.41,[45,52,58],-39.5,1.4,1.22,2.66)
cello(131.09,134.24,53,-36,1.04,1.02)
cello(133.49,136.27,52,-35,.5,1.01,.22)
voices(131.7,135.97,[57,64],-39,1.94,.97,2.3)
passing(135.62,1.56,-30,-.85,79,866)
strike(135.98,-24.5,2.53,48.996)
bass(135.55,142.59,38,-32,.66,2.91)
chord(135.64,142.47,[45,50,57],-35,.86,2.92)
voices(135.66,142.37,[50,57,65],-35.3,1.58,2.68)
cello(135.66,141.98,50,-32,.93,2.12,.42)
felt(138.65,62,-30,-.24,2.21)
felt(139.06,69,-34,.28,2.35)
print('notes synthesized',perf_counter()-t0,flush=True)
# Stony chamber impulse, frequency-dependent reverberation time.
def chamber(audio,send,wet,rt):
 t=sl(round(S*rt))
 room=np.zeros_like(audio)
 for ch in range(2):
  ir=0
  for lo,hi,d,level in [(82,412,rt,.68),(400,2010,rt*.82,1.),(1900,7200,rt*.48,.6)]:
   v=air(len(t),lo,hi)*soft((t-.026)/.037)*np.exp(-6.9*t/d)
   ir=ir+v*(level/np.linalg.norm(v))
  for k,a in enumerate((.33,-.29,.21,.17,-.14,.11)):
   ir[round(S*(.027+k*.012+rand()*.014))]+=a
  src=audio[:,ch]*.72+audio[:,1-ch]*.28
  room[:,ch]=sig.oaconvolve(src,ir.astype(np.float32))[:length]
 # Source-energy reference prevents random comb resonance from altering level.
 return send*audio+wet*neq(room,64,'high')*np.std(audio)/np.std(room)
mix=chamber(bow,.89,.52,3.54)+chamber(voice,.77,.71,5.25)+chamber(keys,.94,.62,4.27)+chamber(airfx,.97,.22,2.15)
mix=neq(neq(mix,31,'high'),8100,'low')
mix=sig.resample_poly(mix,2,1,axis=0)[:samples]
write(W/'partition.wav',48000,mix.astype(np.float32))
print('synthesis complete',perf_counter()-t0,flush=True)
