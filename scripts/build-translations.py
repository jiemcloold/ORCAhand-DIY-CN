"""Build display dictionaries; keep technical keys out of control logic."""
import json,re
from pathlib import Path
root=Path(__file__).resolve().parents[1]
def norm(s): return re.sub(r'\s+',' ',s).strip()
d={}
for line in (root/'translations/zh-CN.tsv').read_text().splitlines():
 if '\t' in line:
  a,b=line.split('\t',1);d[norm(a)]=b
out=root/'vendor/ui/frontend/src/i18n'

src=json.loads((root/'translations/template-patterns.json').read_text());patterns=[]
for line in (root/'translations/templates-zh.tsv').read_text().splitlines():
 i,tr=line.split('\t',1);patterns.append([src[int(i)]['text'],tr])
back=json.loads((root/'translations/backend-translation-source.json').read_text())
for line in (root/'translations/backend-zh.tsv').read_text().splitlines():
 i,tr=line.split('\t',1);source=back[int(i)]['text']
 if '%' in source:
  def numbered(text):
   index=iter(range(50))
   return re.sub(r'%[.0-9]*[sdrf]',lambda m:'{'+str(next(index))+'}',text)
  source,tr=numbered(source),numbered(tr)
 if re.search(r'\{\d+\}',source):patterns.append([source,tr])
 else:d[norm(source)]=tr
(out/'zh-CN.json').write_text(json.dumps(d,ensure_ascii=False,indent=2))
patterns.sort(key=lambda x:len(re.sub(r'\{\d+\}','',x[0])),reverse=True)
(out/'patterns.json').write_text(json.dumps(patterns,ensure_ascii=False,indent=2))
print(f'{len(d)} fixed phrases; {len(patterns)} dynamic patterns')
