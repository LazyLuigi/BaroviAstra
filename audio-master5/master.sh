set -eu
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python audio-master5/master.py >audio-master5/master.log 2>&1 || { tail -10 audio-master5/master.log; exit 1; }
cat audio-master5/master.log
ffmpeg -v info -i media/barovia-master5.wav -af ebur128=peak=true -f null - 2>audio-master5/master-measures.log; tail -13 audio-master5/master-measures.log
ffmpeg -v error -y -i media/barovia-master5.wav -c:a aac -b:a 256k audio-master5/codec-check.m4a
ffmpeg -v info -i audio-master5/codec-check.m4a -af ebur128=peak=true -f null - 2>audio-master5/encoded.log;tail -13 audio-master5/encoded.log
