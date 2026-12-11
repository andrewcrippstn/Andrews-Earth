import re
from playwright.sync_api import sync_playwright
s=open('/home/claude/proj/sea-creatures-egg/sea-creatures-egg.js',encoding='utf-8').read()
a=s.index("    const FALL = {"); b=s.index("    let frT = 0;")
mod=s[a:b]
html='<html><body style="margin:0;background:#345"><div id="m" style="position:relative;width:1000px;height:640px;background:#2a6f8a"><canvas id="sc-fall" style="position:absolute;inset:0"></canvas></div></body></html>'
js="""(()=>{const fall=document.getElementById('sc-fall'),map={getContainer:()=>document.getElementById('m')},oceanRGB=()=>[31,95,120];
"""+mod+"""
const pts=[],nr=[];const cx=500,cy=320,rx=300,ry=190;for(let i=0;i<500;i++){const t=i/500*6.2832,r=1+.04*Math.sin(t*17)+.03*Math.sin(t*41);pts.push([cx+Math.cos(t)*rx*r,cy+Math.sin(t)*ry*r]);const nx=Math.cos(t)/rx,ny=Math.sin(t)/ry,l=Math.hypot(nx,ny);nr.push([nx/l,ny/l])}
FALL.pts=pts;FALL.nr=nr;FALL.wf=window.__wf||'cascade';fallSync();window.__fd=(T)=>fallDraw(T);})()"""
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1000,'height':640}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.set_content(html); pg.evaluate(js); pg.wait_for_timeout(500); pg.screenshot(path='fall.png')
    t=pg.evaluate("(()=>{const a=performance.now();for(let i=0;i<20;i++)window.__fd(i*.1);return (performance.now()-a)/20})()")
    print('draw ms',round(t,1),'errors',errs); b.close()
