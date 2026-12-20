import sys; sys.path.insert(0,'/home/claude/proj/tests-1.14.0')
from e3dboot import *
JS="""()=>{const r=s=>{const e=document.querySelector(s);if(!e||e.hidden||!e.offsetParent&&getComputedStyle(e).position!=='fixed')return null;const b=e.getBoundingClientRect();return b.width?+(b.left+b.width/2).toFixed(1):null};
 const pad=document.querySelector('#e3d-pad'),cs=getComputedStyle(pad);
 const ctr=[...pad.querySelectorAll('.oc-box,.ring,.stk,.zv-orbit,.zv-classic,.zs')].map(e=>e.getBoundingClientRect()).filter(b=>b.width);
 return {vtog:r('#e3d-vtog'),cmp:r('#e3d-cmp'),padPad:cs.padding,zoomCtr:(()=>{const z=pad.querySelector('.zs');if(!z)return null;const b=z.getBoundingClientRect();return +(b.left+b.width/2).toFixed(1)})(),
  big:(()=>{const e=pad.querySelector('.oc-ring')||pad.querySelector('.ring')||pad.querySelector('.stk');if(!e)return null;const b=e.getBoundingClientRect();return +(b.left+b.width/2).toFixed(1)})(),
  right:Math.max(...[...document.querySelectorAll('#e3d-cluster *')].map(e=>e.getBoundingClientRect().right))}}"""
with sync_playwright() as p:
    b,pg,errs=boot(p); W=pg.evaluate("innerWidth")
    print('2D',pg.evaluate(JS)); pg.screenshot(path='/tmp/a2d.png',clip={'x':W-200,'y':50,'width':200,'height':400})
    pg.click('#e3d-vtog'); pg.wait_for_function("Earth3D.mode()==='free'",timeout=40000); pg.wait_for_timeout(1500)
    for m in ['cube','earth','drone']:
        pg.evaluate("(m)=>{const s=document.createElement('div');document.body.appendChild(s);Earth3D.renderPanel(s);const sel=[...s.querySelectorAll('select')].find(x=>[...x.options].some(o=>o.value==='drone'));sel.value=m;sel.dispatchEvent(new Event('change'));s.remove()}",m); pg.wait_for_timeout(300)
        mx=0
        for hd in range(0,360,15):
            pg.evaluate(f"(()=>{{Earth3D.debug.cam.heading=Earth3D.debug.goal.heading={hd}*Math.PI/180}})()"); pg.wait_for_timeout(50)
            mx=max(mx,pg.evaluate("Math.max(...[...document.querySelectorAll('#e3d-pad *')].map(e=>e.getBoundingClientRect().right))"))
        print(m,pg.evaluate(JS),'max right incl. turning',round(mx,1),'margin',round(W-mx,1)); pg.screenshot(path=f'/tmp/a_{m}.png',clip={'x':W-200,'y':0,'width':200,'height':560})
    print(errs[:3]); b.close()
