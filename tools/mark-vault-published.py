"""One-time Quartz Syncer eligibility setup. Dry run by default. Never publishes."""
import argparse
import codecs
import json
import os
import re
import stat
import tempfile
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("vault", type=Path, help="Path to your local PSA Docs vault")
parser.add_argument("--apply", action="store_true", help="Write flags after review and backup")
args = parser.parse_args()
root = args.vault.expanduser().resolve(strict=True)
manifest = Path(__file__).resolve().parents[1] / "migration/legacy-urls.json"
names = json.loads(manifest.read_text(encoding="utf-8")).values()
paths = sorted({"Welcome.md" if x == "index.md" else x for x in names})
if len(paths) != 734:
    raise SystemExit("Expected the original 734-note manifest. No files changed.")

def marked(data):
    """Insert a new key only. Keep all other bytes, including BOM and line endings."""
    bom = codecs.BOM_UTF8 if data.startswith(codecs.BOM_UTF8) else b""
    text = data[len(bom):].decode("utf-8")
    newline = "\r\n" if "\r\n" in text else "\n"
    flag = "quartz_publish: true" + newline
    start = re.match(r"\A---[ \t]*(?:\r?\n|$)", text)
    if not start:
        return bom + ("---" + newline + flag + "---" + newline + newline + text).encode()
    end = re.compile(r"^---[ \t]*\r?$", re.M).search(text, start.end())
    if not end:
        raise ValueError("unclosed frontmatter")
    body = text[start.end():end.start()]
    if body.lstrip().startswith(("{", "[", "- ")):
        raise ValueError("nonstandard frontmatter")
    for key in ("publish", "quartz_publish", "draft"):
        pattern = rf"""^[ \t]*['"]?{key}['"]?[ \t]*:[ \t]*([^\r\n]*)"""
        values = re.findall(pattern, body, re.M | re.I)
        if not values:
            continue
        val = values[0].split("#", 1)[0].strip().lower()
        if len(values) != 1 or val != ("false" if key == "draft" else "true"):
            raise ValueError("review existing " + key + " setting")
    if re.search(r"""^[ \t]*['"]?quartz_publish['"]?[ \t]*:""", body, re.M | re.I):
        return data
    return bom + (text[:start.end()] + flag + text[start.end():]).encode()

changes = []
errors = []
for name in paths:
    path = root / name
    try:
        if not path.is_file() or path.resolve() != path or not path.resolve().is_relative_to(root):
            raise ValueError("missing or linked path")
        before = path.read_bytes()
        after = marked(before)
        if after != before:
            changes.append((path, before, after))
    except (OSError, ValueError) as error:
        errors.append(f"{name} ({error})")
if errors:
    print("\n".join(errors[:30]))
    raise SystemExit(f"{len(errors)} paths need review. No files changed.")
print(f"{len(paths)} public paths found. {len(changes)} would receive quartz_publish: true.")
if not args.apply:
    print("Dry run only. Back up the vault and review local edits before using --apply.")
    raise SystemExit(0)
for path, before, after in changes:
    if path.resolve() != path or path.read_bytes() != before:
        raise SystemExit(f"File changed during setup. Stopped at {path}. Recheck your vault.")
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temp:
        temp.write(after)
    try:
        os.chmod(temp.name, stat.S_IMODE(path.stat().st_mode))
        os.replace(temp.name, path)
    finally:
        Path(temp.name).unlink(missing_ok=True)
print(f"Updated {len(changes)} local notes. Nothing was sent to GitHub or Obsidian Publish.")
