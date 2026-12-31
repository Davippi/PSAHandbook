"""One-time migration of exact, already-public assets. Reject unexpected bytes."""
import concurrent.futures as cf, hashlib, json, os, sys, urllib.request
from pathlib import Path
from urllib.parse import quote
ROOT=Path(__file__).resolve().parents[1]
BASE='https://publish-01.obsidian.md/access/15652b7ba84a101f467e188512d84a40/'
entries=json.loads((ROOT/'migration/bootstrap-assets.json').read_text())
def restore(e):
    dest=ROOT/e['dest']
    assert dest.resolve().is_relative_to((ROOT/'content/_media').resolve())
    assert isinstance(e['bytes'],int) and 0<e['bytes']<=25*1024*1024
    if dest.is_file() and hashlib.sha256(dest.read_bytes()).hexdigest()==e['sha256']: return True
    url=BASE+quote(e['source'],safe="/-._~")
    for _ in range(3):
        try:
            with urllib.request.urlopen(url,timeout=40) as response:
                body=response.read(e['bytes']+1)
            if len(body)==e['bytes'] and hashlib.sha256(body).hexdigest()==e['sha256']:
                dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(body);return True
        except Exception:continue
    return False
bad=[]
with cf.ThreadPoolExecutor(max_workers=8) as pool:
    for e,ok in zip(entries,pool.map(restore,entries)):
        if not ok:bad.append(e['dest'])
if bad:
    print('Unavailable or changed since migration snapshot:',bad,file=sys.stderr)
    sys.exit(1)
print(f'Verified {len(entries)} original media assets by SHA-256')
