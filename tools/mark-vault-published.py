"""Mark exactly the notes listed in the legacy sitemap for Quartz Syncer.
Dry run by default; use --apply only after checking the output and backing up your vault."""
import argparse,json,re
from pathlib import Path
p=argparse.ArgumentParser()
p.add_argument('vault',type=Path,help='path to your local PSA Obsidian vault')
p.add_argument('--apply',action='store_true')
args=p.parse_args()
manifest=json.loads((Path(__file__).resolve().parents[1]/'migration/legacy-urls.json').read_text())
paths=sorted({'Welcome.md' if x=='index.md' else x for x in manifest.values()})
root=args.vault.expanduser().resolve()
errors=[x for x in paths if not (root/x).is_file() or not (root/x).resolve().is_relative_to(root)]
if errors:
    print(f'{len(errors)} published files were not found. No files changed.')
    print('\n'.join(errors[:30]));raise SystemExit(1)
changes=[]
for x in paths:
    f=root/x
    s=f.read_text(encoding='utf-8-sig')
    front=re.match(r'\A---[ \t]*\n(.*?)\n---[ \t]*(?=\n|$)',s,re.S)
    if front:
        body=front.group(1)
        if re.search(r'^publish:\s*true\s*(?:#.*)?$',body,re.M|re.I):continue
        if re.search(r'^publish\s*:',body,re.M):
            body=re.sub(r'^publish\s*:.*$','publish: true',body,count=1,flags=re.M)
        else:body+='\npublish: true'
        out='---\n'+body+'\n---'+s[front.end():]
    else:out='---\npublish: true\n---\n\n'+s
    changes.append((f,out))
print(f'{len(paths)} exact public note paths verified; {len(changes)} require publish: true. No unlisted notes touched.')
if args.apply:
    for f,out in changes:
        tmp=f.with_name(f.name+'.psa-publish-tmp');tmp.write_text(out,encoding='utf-8');tmp.replace(f)
    print('Publication flags updated.')
else:print('Dry run only. Run again with --apply after backup and review.')
