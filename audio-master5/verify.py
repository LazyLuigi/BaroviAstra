from scipy.io.wavfile import read
from scipy import signal
from pathlib import Path
from timing import speed, samples, peals
import numpy as np
W=Path(__file__).resolve().parent
S,a=read(W.parent/'media'/'barovia-grand-tour.wav')
s,b=read(W.parent/'media'/'barovia-master5.wav')
assert s==S==48000
assert a.shape==b.shape==(samples,2)
assert (b[-1]==0).all() and (b[0]==0).all()
assert np.abs(b).max()<32767
times = [t/speed for t in (2.,12.,16.8,27.,54.,96.,124.,135.7,140.)]
for t in sorted(times+[flash/speed+delay for flash,delay in peals]):
 start=round(S*t)
 x=a[start:start+S//2,0].astype('float32')
 y=b[start:start+S//2,0].astype('float32')
 x,y=(signal.sosfilt(signal.butter(2,[500,8000],fs=S,output='sos',btype='bandpass'),z) for z in [x,y])
 r=signal.correlate(y,x,mode='full')/(np.linalg.norm(x)*np.linalg.norm(y))
 lag=np.argmax(r)-len(x)+1
 print('s',t,'correlation',round(r.max(),3),'lag',lag,'samples')
 assert abs(lag)<3
