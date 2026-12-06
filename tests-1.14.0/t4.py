import sys,base64,math; sys.path.insert(0,'/home/claude/proj/tests-1.14.0')
from e3dboot import *
with sync_playwright() as p:
    b,pg,errs=boot(p)
    gj=base64.b64encode(open('/home/claude/proj/tests-1.14.0/places.geojson','rb').read()).decode()
    pg.evaluate('''(b64)=>{const bin=atob(b64),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);const dt=new DataTransfer();dt.items.add(new File([u],'places.geojson',{type:'application/geo+json'}));window.dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:True,cancelable:true}));}'''.replace('True','true'),gj); pg.wait_for_timeout(2500)
    items=pg.evaluate("AE_EGG_HOST.getPlaces().map(p=>[p.id,p.type,p.name])"); print(items)
    tb=pg.locator('#map-tools').bounding_box(); pg.screenshot(path='/tmp/tools.png',clip={'x':tb['x']-4,'y':tb['y']-4,'width':tb['width']+8,'height':tb['height']+8})
    pg.evaluate("AE_EGG_HOST.map.setView([-42.446,146.604],15,{animate:false})"); pg.click('#e3d-vtog'); pg.wait_for_function("Earth3D.mode()==='free'",timeout=40000); pg.wait_for_timeout(2500)
    print('pins',pg.locator('.e3d-pin').count(),'shown',pg.locator('.e3d-pin:not([style*="display: none"])').count())
    # hover via the real host path: open Places list and hover rows
    pg.click('.rail-btn[data-subrail="places"]'); pg.wait_for_timeout(600)
    pg.evaluate("[...document.querySelectorAll('#subrail .fx-row')].forEach(r=>r.click())"); pg.wait_for_timeout(500)
    names=pg.evaluate("[...document.querySelectorAll('#subrail .fx-row')].map(r=>r.innerText.split('\\n')[0])"); print('rows',names)
    res={}
    for i,nm in enumerate(names):
        pg.evaluate("(i)=>{const r=document.querySelectorAll('#subrail .fx-row')[i];r.dispatchEvent(new MouseEvent('mouseenter',{bubbles:false}))}",i); pg.wait_for_timeout(400)
        res[nm]=pg.evaluate("[document.querySelectorAll('.e3d-pin.e3d-hl').length,Earth3D.debug.hoverState?Earth3D.debug.hoverState():null]")
        if i==1: pg.screenshot(path='/tmp/hov.png')
        pg.evaluate("(i)=>{const r=document.querySelectorAll('#subrail .fx-row')[i];r.dispatchEvent(new MouseEvent('mouseleave',{bubbles:false}))}",i)
    print(res)
    pg.mouse.move(700,500); pg.wait_for_timeout(400); print('after leave',pg.evaluate("document.querySelectorAll('.e3d-pin.e3d-hl').length"))
    # extents of the 3D controls across the movement range (cube turning, orbit/fly sticks and N badge)
    W=pg.evaluate("innerWidth")
    for mode in ['cube','earth','drone']:
        pg.evaluate("(m)=>{const s=document.createElement('div');document.body.appendChild(s);Earth3D.renderPanel(s);const sel=[...s.querySelectorAll('select')].find(x=>[...x.options].some(o=>o.value==='drone'));sel.value=m;sel.dispatchEvent(new Event('change'));s.remove()}",mode); pg.wait_for_timeout(300)
        mx=0
        for hd in range(0,360,15):
            pg.evaluate(f"(()=>{{Earth3D.debug.cam.heading=Earth3D.debug.goal.heading={hd}*Math.PI/180;Earth3D.debug.cam.pitch=Earth3D.debug.goal.pitch=.9}})()"); pg.wait_for_timeout(60)
            mx=max(mx,pg.evaluate("Math.max(...[...document.querySelectorAll('#e3d-pad *')].map(e=>e.getBoundingClientRect().right).filter(x=>x>0))"))
        # knob pushed fully right in the sticks
        if mode!='cube':
            k=pg.locator('#e3d-pad .stk').first.bounding_box(); pg.mouse.move(k['x']+39,k['y']+39); pg.mouse.down(); pg.mouse.move(k['x']+90,k['y']+39,steps=3); pg.wait_for_timeout(100)
            mx=max(mx,pg.evaluate("Math.max(...[...document.querySelectorAll('#e3d-pad *')].map(e=>e.getBoundingClientRect().right).filter(x=>x>0))")); pg.mouse.up()
        print(mode,'right-most pixel',round(mx,1),'of',W,'margin',round(W-mx,1))
    pg.screenshot(path='/tmp/cube3d.png'); print(errs[:5]); b.close()
