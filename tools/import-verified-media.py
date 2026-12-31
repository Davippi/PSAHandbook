"""Restore exactly the already-public, locally hashed PSA assets from migration zip packages."""
from pathlib import Path
import json, hashlib, zipfile
ROOT=Path(__file__).resolve().parents[1]
expected={e['dest']:(e['bytes'],e['sha256']) for e in json.loads((ROOT/'migration/bootstrap-assets.json').read_text())}
archives=sorted((ROOT/'migration/media-packages').glob('psa-media-*.zip'))
assert len(archives)==19, f'Expected nineteen verified media packages; received {len(archives)}'
seen=set()
for archive in archives:
    with zipfile.ZipFile(archive) as z:
        for item in z.infolist():
            name=item.filename
            if name not in expected or name in seen: raise SystemExit(f'Unexpected or duplicate zip member: {name}')
            size,digest=expected[name]
            if item.file_size!=size: raise SystemExit(f'Unexpected size: {name}')
            data=z.read(item)
            if hashlib.sha256(data).hexdigest()!=digest: raise SystemExit(f'Unexpected SHA-256: {name}')
            dest=ROOT/name
            assert dest.resolve().is_relative_to((ROOT/'content/_media').resolve())
            dest.parent.mkdir(parents=True,exist_ok=True)
            dest.write_bytes(data)
            seen.add(name)
if seen!=set(expected): raise SystemExit(f'Missing {len(set(expected)-seen)} expected media files')
print(f'Verified and restored {len(seen)} exact media files.')
