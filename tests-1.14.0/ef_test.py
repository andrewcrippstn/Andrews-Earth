from playwright.sync_api import sync_playwright
code=open('/home/claude/proj/egg-focus/egg-focus.js').read()
html='<html><body style="margin:0"><div class="map-area" style="position:relative;width:900px;height:600px"><div id="map" style="position:absolute;inset:0"></div></div></body></html>'
setup='''
window.__open=true; let pan=[0,0], Z=8; const el=document.getElementById('map');
window.__pans=[]; window.__zooms=[];
window.AE_EGG_HOST={overlayPanelIds:[],showToast:t=>window.__toast=t,eggMenuOpen:()=>window.__open,map:{getContainer:()=>el,containerPointToLatLng:p=>({lat:-42-(p[1]+pan[1])/1e4,lng:146+(p[0]+pan[0])/1e4}),panBy:(o)=>{pan[0]+=o[0];pan[1]+=o[1];window.__pans.push(o)},getZoom:()=>Z,setZoom:z=>{Z=z;window.__zooms.push(z)},getMinZoom:()=>3,getMaxZoom:()=>19}};
let t0=0; window.__t=()=>t0;
window.SkyDogfight={focusObjects:()=>{const T=performance.now()/1000;return [0,1,2].map(i=>({ref:window.__refs[i],label:'Plane '+i,sub:'RAF',sx:300+i*120+Math.sin(T+i)*40-pan[0],sy:300+Math.cos(T+i)*40-pan[1],r:16,vis:true,hdg:90}))}};
window.__refs=[{},{},{}];
'''
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1000,'height':700}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.set_content(html); pg.evaluate(setup); pg.add_script_tag(content=code); pg.evaluate('EggFocus.on()'); pg.wait_for_timeout(700)
    print('open',pg.evaluate('EggFocus.isOpen()'),'bar',pg.evaluate("document.getElementById('ef-bar').className"), pg.evaluate("document.getElementById('ef-bar').textContent.slice(0,60)"))
    # click the object nearest (420,300)
    st=pg.evaluate('EggFocus.debug.collect(),EggFocus.debug.state().objs.map(o=>[o.sx,o.sy])'); print('objs',st[:3])
    o=st[1]; pg.mouse.click(o[0],o[1]); pg.wait_for_timeout(300)
    print('selected',pg.evaluate('EggFocus.selected()'))
    for cam in ['follow','chase','cine','over','free']:
        pg.evaluate('c=>EggFocus.setCamera(c)',cam); pg.wait_for_timeout(1200)
        r=pg.evaluate("(()=>{const q=document.querySelector('.ef-ring');const o=EggFocus.debug.state().selObj;return [q.style.display,Math.round(o.sx),Math.round(o.sy),window.__pans.length,window.__zooms.length]})()"); print(cam,r)
    for i in range(4):
        pg.wait_for_timeout(700)
        d=pg.evaluate("(()=>{const q=document.querySelector('.ef-ring').getBoundingClientRect(),m=document.getElementById('map').getBoundingClientRect(),o=EggFocus.debug.state().selObj;return [Math.round(q.left+q.width/2-m.left-o.sx),Math.round(q.top+q.height/2-m.top-o.sy)]})()")
        print('ring centre minus object (should be ~0,0):',d)
    pg.screenshot(path='ef.png')
    pg.keyboard.press(']'); pg.wait_for_timeout(200); print('after ]',pg.evaluate('EggFocus.selected()'))
    pg.evaluate('EggFocus.off()'); pg.wait_for_timeout(500)
    print('closed: open',pg.evaluate('EggFocus.isOpen()'),'sel',pg.evaluate('EggFocus.selected()'),'bar',pg.evaluate("document.getElementById('ef-bar').className"),'ring',pg.evaluate("document.querySelector('.ef-ring').style.display"))
    print('errors',errs); b.close()
