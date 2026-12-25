"""Build deterministic release archives from an allowlist. Validate CRC and entry points."""
from pathlib import Path
import json,sys,zipfile,hashlib
def archive(name,roots,prefix=''):
    output=Path(name+'.zip')
    with zipfile.ZipFile(output,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        for item in roots:
            base=Path(item)
            if not base.exists():raise FileNotFoundError(item)
            for p in sorted(base.rglob('*') if base.is_dir() else [base]):
                if not p.is_file() or '__pycache__' in p.parts or p.name.startswith('tmp'):continue
                key=p.relative_to(prefix).as_posix() if prefix else p.as_posix()
                z.writestr(zipfile.ZipInfo(key,(2026,12,20,0,0,0)),p.read_bytes(),compress_type=zipfile.ZIP_DEFLATED)
    with zipfile.ZipFile(output) as z:
        assert z.testzip() is None
        if prefix:
            m=json.loads(z.read('manifest.json'));assert m['manifest_version']==3
            bg=m['background'].get('service_worker') or m['background']['scripts'][0]
            opt=m.get('options_page') or m['options_ui']['page']
            for item in [bg,m['action']['default_popup'],opt,*m['icons'].values(),*m['content_scripts'][0]['js'],'NOTICES.txt']:
                assert z.getinfo(item).file_size>0
        print(output.name,len(z.namelist()),'files',output.stat().st_size,'bytes SHA256',hashlib.sha256(output.read_bytes()).hexdigest())
archive('Nawwe-2.0',['dist'],'dist')
if Path('dist-firefox').exists():
    archive('Nawwe-Firefox-2.0',['dist-firefox'],'dist-firefox')
if '--extension' not in sys.argv:
    archive('Nawwe-Source-2.0',['src','data','public','scripts','tests','docs','dist','README.md','package.json','package-lock.json','vite.config.mjs','tsconfig.json','dashboard.html','popup.html','offscreen.html','.gitignore'])
