"""Rebuild the portable ZIP with source, recorder, offline player and stereo mix."""
from pathlib import Path
import zipfile

base=Path(__file__).resolve().parents[1]
def main():
    out=base/'Barovia-Cinema.zip'
    core=base/'vendor/playwright-core'
    if not (core/'index.mjs').is_file():
        core=base/'node_modules/playwright-core'
    if not (core/'index.mjs').is_file():
        raise RuntimeError('Run npm ci to install Playwright Core.')
    if not (base/'media/barovia-master5.wav').is_file():
        raise RuntimeError('Build the original stereo master first. See audio-master5/README.md.')
    if (base/'public/map.webp').exists() or (base/'dist/map.webp').exists():
        print('Local edition includes the private illustration. Keep this archive private.')
    required=['dist/Barovia.html','dist/index.html','tools/cinema.mjs','media/barovia-master5.wav',
              'vite.config.mjs','RECORD.cmd','ENREGISTRER.cmd','LIRE-MOI.txt',
              'package-lock.json','package.json','index.html','tsconfig.json','.gitignore']
    paths={base/n for n in required}
    paths.update(base.glob('*.md'))
    for folder in ('src','tools','public','media/stills','docs','dist','audio-master5',core):
        for p in (base/folder).rglob('*'):
            if not p.is_file() or p.is_symlink() or '__pycache__' in p.parts:continue
            if p.suffix.lower() in ('.zip','.pyc','.log','.wav','.m4a','.mp4'):continue
            paths.add(p)
    tmp=out.with_suffix('.zip.part')
    with zipfile.ZipFile(tmp,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as z:
        for p in sorted(paths):
            if not p.is_file() or p.is_symlink():raise RuntimeError('Missing '+p.name)
            relative=(Path('vendor/playwright-core')/p.relative_to(core) if core in p.parents
                      else p.relative_to(base))
            z.write(p,'Barovia-Cinema/'+relative.as_posix())
    with zipfile.ZipFile(tmp) as z:
        assert z.testzip() is None
        print(len(z.namelist()),'files,',tmp.stat().st_size,'bytes')
    tmp.replace(out)

if __name__=='__main__':main()
