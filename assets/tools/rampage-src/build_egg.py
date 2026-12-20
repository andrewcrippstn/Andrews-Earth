import json,sys
src=open('/home/claude/work/egg/hobart-rampage.js',encoding='utf-8').read()
sc=json.load(open('/home/claude/work/egg/schema.json'))
for k in ('hr','type'): sc.pop(k,None)
assert '/*SCHEMA_JSON*/ null' in src
out=src.replace('/*SCHEMA_JSON*/ null', json.dumps(sc,separators=(',',':')))
import os; os.makedirs('/home/claude/test/hobart-rampage',exist_ok=True)
open('/home/claude/test/hobart-rampage/hobart-rampage.js','w',encoding='utf-8').write(out)
open('/home/claude/work/egg/hobart-rampage.built.js','w',encoding='utf-8').write(out)
print('built',len(out))
