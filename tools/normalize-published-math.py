"""Convert Obsidian math syntax to Quartz/KaTeX only in the temporary build copy."""
from pathlib import Path
import re,sys
root=Path(sys.argv[1])
changed=0
for path in root.rglob('*.md'):
    original=path.read_text(encoding='utf-8')
    lines=original.splitlines(keepends=True)
    out=[]
    i=0
    fence=None
    while i<len(lines):
        line=lines[i]
        marker=re.match(r'^ {0,3}(`{3,}|~{3,})',line)
        if marker:
            if not fence:fence=marker.group(1)[0]
            elif marker.group(1)[0]==fence:fence=None
            out.append(line);i+=1;continue
        # Obsidian accepts $$formula\nmore formula$$. Remark Math needs delimiters on their own lines.
        opening=re.match(r'^( {0,3})\$\$([^\n]+)\n$',line)
        if not fence and opening and opening.group(2).strip() and '$$' not in opening.group(2):
            for j in range(i+1,min(i+16,len(lines))):
                nxt=lines[j]
                if not nxt.strip():break
                closing=re.match(r'^(.*?)\$\$[ \t]*(\n|$)',nxt)
                if closing and closing.group(1).strip():
                    out.extend([opening.group(1)+'$$\n',opening.group(2)+'\n',*lines[i+1:j],closing.group(1)+'\n',opening.group(1)+'$$'+closing.group(2)])
                    i=j+1
                    break
                if '$$' in nxt:break
            else:j=-1
            if i and i>j and j>=0:continue
        out.append(line);i+=1
    fixed=''.join(out)
    # Only rewrite complete display math blocks, preserving every number and operator.
    def normalize(m):
        b=m.group(2)
        b=re.sub(r'(?<!\\)(?<=\d)%',r'\\%',b)
        b=b.replace(r'\text{→ Not considered simplified}',r'\to\ \text{Not considered simplified}')
        if r'\hline' in b and '&' not in b:
            b=b.replace(r'\begin{align*}',r'\begin{array}{r}').replace(r'\end{align*}',r'\end{array}')
        return m.group(1)+b+m.group(3)
    fixed=re.sub(r'(?ms)(^ {0,3}\$\$[ \t]*\n)(.*?)(^ {0,3}\$\$[ \t]*(?:\n|$))',normalize,fixed)
    # Fix literal percentages in inline math / one-line display blocks, and the observed text-arrow example.
    def normalize_inline(m):
        b=re.sub(r'(?<!\\)(?<=\d)%',r'\\%',m.group(2))
        b=b.replace(r'\text{→ move decimal 3 places}',r'\to\ \text{move decimal 3 places}')
        return m.group(1)+b+m.group(1)
    fixed=re.sub(r'(?<!\$)(\${1,2})(?!\$)([^$\n]+)\1(?!\$)',normalize_inline,fixed)
    if fixed!=original:
        path.write_text(fixed,encoding='utf-8')
        changed+=1
print(f'Normalized Obsidian math formatting in {changed} temporary notes')
