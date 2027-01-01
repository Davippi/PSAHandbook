"""Fail builds missing any currently published note. Generate exact canonical sitemap and legacy 301s."""
from pathlib import Path
from urllib.parse import urlsplit,unquote,unquote_plus,quote,quote_plus
from html.parser import HTMLParser
import xml.etree.ElementTree as ET
import csv,json,os,hashlib
ROOT=Path(__file__).resolve().parents[1]
DIST=ROOT/'dist'
legacy=json.loads((ROOT/'migration/legacy-urls.json').read_text())
index=json.loads((DIST/'static/contentIndex.json').read_text())
byfile={v['filePath']:slug for slug,v in index.items()}
mode=os.environ.get('PSA_BUILD_MODE','staging')
host='docs.primesystemsacademy.com' if mode=='production' else os.environ.get('PSA_STAGING_HOST','psa-quartz-staging.invalid')
class Page(HTMLParser):
    def __init__(self):super().__init__();self.canonicals=[];self.robots=''
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='link' and a.get('rel')=='canonical':self.canonicals.append(a.get('href'))
        if tag=='meta' and a.get('name')=='robots':self.robots=a.get('content','')
if os.environ.get('PSA_REQUIRE_ALL_LEGACY','1')=='1':
    assets=json.loads((ROOT/'migration/bootstrap-assets.json').read_text())
    for entry in assets:
        # Syncer now publishes each attachment at its vault path. The original
        # migration manifest still provides the size and SHA-256 to verify.
        asset=ROOT/'content'/entry['source']
        if not asset.is_file() or asset.stat().st_size!=entry['bytes'] or hashlib.sha256(asset.read_bytes()).hexdigest()!=entry['sha256']:
            raise SystemExit('Missing or altered original migration media: '+entry['source'])
    print(f'Verified {len(assets)} original media attachments')
missing=[v for v in legacy.values() if v not in byfile]
if missing and os.environ.get('PSA_REQUIRE_ALL_LEGACY','1')=='1':raise SystemExit(f'{len(missing)} published notes missing from build: {missing[:15]}')
redirects={};canonical_by_legacy={};all_canonicals={}
for path,slug in byfile.items():
    disk=DIST/(slug+'.html')
    if not disk.is_file():raise SystemExit('Missing emitted page '+str(disk))
    source=disk.read_text()
    if 'class="katex-error"' in source:
        if os.environ.get('PSA_REQUIRE_ALL_LEGACY','1')=='1':
            raise SystemExit('Unrendered math in ' + path)
        print('Warning: unrendered math in ' + path)
    page=Page();page.feed(source)
    assert len(page.canonicals)==1,(path,page.canonicals)
    url=page.canonicals[0]
    assert urlsplit(url).scheme=='https' and urlsplit(url).netloc==host,(path,url)
    assert url not in all_canonicals.values(),('duplicate canonical',path,url)
    assert ('noindex' not in page.robots if mode=='production' else 'noindex' in page.robots),(path,page.robots)
    all_canonicals[path]=url
canonical_paths={unquote(urlsplit(url).path) for url in all_canonicals.values()}
# Pages matches encoded punctuation literally. Also cover the browser spelling
# of historical URLs seen in Search Console without expanding every variant.
browser_paths=set(json.loads((ROOT/'migration/browser-paths.json').read_text()))
def add_redirect(old_path,new):
    new_path=urlsplit(new).path
    decoded=unquote_plus(old_path)
    variants={old_path,quote(decoded,safe="/-._~")}
    # Old Publish links can leave the colon before a space literal (Review:).
    # Limit this to that punctuation context to avoid Pages :name placeholders.
    if ': ' in decoded:
        variants.add(quote(decoded,safe='/').replace('%3A%20', ':%20'))
        variants.add(quote_plus(decoded,safe='/').replace('%3A+', ':+'))
    if decoded[1:] in browser_paths:
        variants.add(quote(decoded,safe="/,!'()&"))
    # A literal trailing '?' starts an empty query and never reaches Pages.
    if decoded.endswith('?'):
        variants.update({quote(decoded[:-1],safe="/"),quote_plus(decoded[:-1],safe="/")})
    for variant in variants:
        if unquote(variant)==unquote(new_path):continue
        if unquote(variant) in canonical_paths:raise SystemExit('Redirect would hide a published page '+variant)
        if len(f'{variant} {new_path} 301')>1000:raise SystemExit('Redirect too long '+variant)
        if variant in redirects and redirects[variant]!=new_path:raise SystemExit('Ambiguous redirect '+variant)
        redirects[variant]=new_path
for old,path in legacy.items():
    if path not in all_canonicals:continue # intentionally unpublished after cutover
    new=all_canonicals[path]
    canonical_by_legacy[old]=new
    add_redirect(urlsplit(old).path,new)
# Preserve pre-migration names even when Syncer rewrites note frontmatter.
# New vault aliases are not automatically public redirects.
aliases=json.loads((ROOT/'migration/legacy-aliases.json').read_text())
for name,path in aliases.items():
    if path not in legacy.values():raise SystemExit('Unknown historical note '+path)
    if path not in all_canonicals:continue
    add_redirect('/'+quote_plus(name,safe="/-._~!'()"),all_canonicals[path])
# Preserve the complete redirect map for verification and rollback. Only retire
# Pages rules whose exact source AND destination were verified at Cloudflare.
assert not any(dst in redirects for dst in redirects.values()),'Redirect chain detected'
bulk={}
bulk_host='docs.primesystemsacademy.com'
with (ROOT/'migration/psa_library_legacy.csv').open(encoding='utf-8',newline='') as handle:
    for row in csv.reader(handle):
        src,dst,*flags=row
        if (not src.startswith(bulk_host+'/') or not dst.startswith('https://'+bulk_host+'/')
            or flags!=['301','TRUE','FALSE','FALSE','FALSE']):
            raise SystemExit('Unexpected Bulk Redirect host or settings: '+src)
        path=src[len(bulk_host):]
        if path in bulk or unquote(path) in canonical_paths:
            raise SystemExit('Duplicate or conflicting Bulk Redirect: '+src)
        bulk[path]=urlsplit(dst).path
fallbacks=set(json.loads((ROOT/'migration/pages-fallbacks.json').read_text()))
pages=dict(redirects)
if mode=='production' and os.environ.get('PSA_RESTORE_PAGES_REDIRECTS')!='1':
    for path,target in bulk.items():
        if path in redirects and redirects[path]!=target:
            raise SystemExit('Update the live Bulk Redirect and its CSV before changing '+path)
        if path not in fallbacks:
            pages.pop(path,None)
    retired_bulk=set(bulk)-set(redirects)
    if retired_bulk:
        print(f'Warning: review {len(retired_bulk)} Cloudflare sources for removed notes.')
if len(pages)>2000:
    raise SystemExit(f'{len(pages)} redirects exceeds Cloudflare Pages static limit')
(DIST/'_redirects').write_text(''.join(f'{a} {b} 301\n' for a,b in sorted(pages.items())))
# Sitemap uses the canonical URL emitted in each real content page, rather than a second URL serializer.
# Do not invent lastmod dates from migration file timestamps.
ns='http://www.sitemaps.org/schemas/sitemap/0.9'
ET.register_namespace('',ns)
root=ET.Element(f'{{{ns}}}urlset')
for url in sorted(all_canonicals.values()):
    ET.SubElement(ET.SubElement(root,f'{{{ns}}}url'),f'{{{ns}}}loc').text=url
ET.ElementTree(root).write(DIST/'sitemap.xml',encoding='utf-8',xml_declaration=True)
summary={'mode':mode,'host':host,'current_published_notes':len(legacy),'built_notes':len(byfile),'canonical_count':len(all_canonicals),'legacy_redirects':len(redirects),'bulk_covered':len(redirects)-len(pages),'pages_redirects':len(pages),'missing':missing}
(ROOT/'migration/build-check.json').write_text(json.dumps(summary,indent=2))
(ROOT/'migration/url-map.json').write_text(json.dumps(canonical_by_legacy,indent=2,ensure_ascii=False))
print(json.dumps(summary))
