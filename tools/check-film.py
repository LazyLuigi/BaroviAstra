"""Decode the intro or the Grand Tour. Validate PTS, audio and chapter/caption metadata."""
from pathlib import Path
import math
import json
import subprocess as sp
import sys
import numpy as np


def probe(file, *args):
    return json.loads(sp.check_output(['ffprobe', '-v', 'error', *args, '-of', 'json', file]))


def verify(file, cues_path=None):
    info = probe(file, '-show_streams', '-show_chapters')
    streams = info['streams']
    video = next(x for x in streams if x['codec_type']=='video')
    audio = next(x for x in streams if x['codec_type']=='audio')
    print(file.name,video['codec_name'],video['width'],video['height'],video['avg_frame_rate'],
          audio['codec_name'],audio['channels'],audio['sample_rate'])
    fps = {(1920,1080):60,(1280,720):30}[(video['width'],video['height'])]
    assert video['avg_frame_rate']==f'{fps}/1'
    assert (audio['channels'],audio['sample_rate'])==(2,'48000')
    tour = bool(cues_path or 'grand-tour' in file.name or info['chapters'])
    timing = json.loads((Path(__file__).resolve().parents[1]/'src/timing.json').read_text())
    duration = timing['cueLengths'][13 if tour else 0] / timing['speed']
    count = math.ceil(fps * duration - 1e-8)
    seconds = count / fps
    assert all(abs(float(s['duration'])-seconds)<.025 for s in [video,audio])
    if tour:
        chapters = info['chapters']
        titles = [c['tags']['title'] for c in chapters]
        assert len(chapters)==len(set(titles))==22
        assert abs(float(chapters[0]['start_time']))<.001
        assert abs(float(chapters[-1]['end_time'])-seconds)<.001
        for a,b in zip(chapters,chapters[1:]):
            assert abs(float(a['end_time'])-float(b['start_time']))<.001
        subs = [s for s in streams if s['codec_type']=='subtitle']
        assert [x['tags']['language'] for x in subs]==['eng','fra']
        assert all(x['codec_name']=='mov_text' for x in subs)
        cues = json.loads(Path(cues_path).read_text()) if cues_path else None
        if cues:
            assert titles==[p['en'] for p in cues]
            for p,c in zip(cues,chapters):
                assert float(c['start_time'])<=p['t']<float(c['end_time'])
        for index,lang in enumerate(['en','fr']):
            out=sp.check_output(['ffmpeg','-v','error','-i',file,'-map',f'0:s:{index}','-f','srt','-']).decode()
            assert out.count(' --> ')==22
            if cues:
                assert all(p[lang] in out.splitlines() for p in cues)
        print('Verified 22 chapters and both sets of 22 captions')
    packets = probe(file,'-select_streams','v','-show_packets','-show_entries','packet=pts_time')['packets']
    pts = np.sort([float(x['pts_time']) for x in packets])
    assert len(pts)==count and np.allclose(pts,np.arange(count)/fps,atol=.00001,rtol=0)
    args = ['ffmpeg','-v','error','-xerror','-threads','3','-i',file]
    samples = sp.check_output(args+['-map','0:a:0','-f','f32le','-'])
    wave = np.frombuffer(samples,dtype='<f4')
    assert np.isfinite(wave).all() and len(wave)>=2*round(48000*duration)
    peak = float(np.max(np.abs(wave)))
    assert .001<peak<1
    print('PCM peak dBFS',round(20*np.log10(peak),2))
    seq = sp.check_output(args+['-map','0:v:0','-filter_threads','1','-vf','scale=160:90:flags=area','-pix_fmt','gray','-fps_mode','passthrough','-f','rawvideo','-'])
    shots = np.frombuffer(seq,dtype=np.uint8).reshape((count,90*160))
    lum = shots.mean(1)
    delta = np.empty(count-1)
    for i in range(0,len(delta),120):
        delta[i:i+120]=np.abs(np.diff(shots[i:i+121].astype('i2'),axis=0)).mean(1)
    print('Mean brightness min, median, max',np.round(np.percentile(lum,[0,50,100]),2))
    print('Interframe difference p50, p95, max',np.round(np.percentile(delta,[50,95,100]),3))
    print('Largest changes at seconds',np.round((1+np.argsort(delta)[-8:][::-1])/fps,3))
    print('Frames with all pixels < 5',int((shots.max(1)<5).sum()),'identical thumbnail pairs',int((delta==0).sum()))
    assert not (shots.max(1)<5).any()
    print(f'Verified {count} decoded images, stable {fps} Hz PTS, {seconds} s stereo audio')


if __name__=='__main__':
    verify(Path(sys.argv[1] if len(sys.argv)>1 else 'media/barovia-through-the-mists.mp4'),
           sys.argv[2] if len(sys.argv)>2 else None)
