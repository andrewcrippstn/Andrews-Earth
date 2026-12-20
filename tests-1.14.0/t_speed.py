from e3dboot import *
import base64, time
with sync_playwright() as p:
    b,pg,errs=boot(p, hgt=False); logs=[]; pg.on('console', lambda m: logs.append(m.text))
    gj=base64.b64encode(open('/tmp/many.geojson','rb').read()).decode()
    pg.evaluate('''(b64)=>{const bin=atob(b64),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);const dt=new DataTransfer();dt.items.add(new File([u],'many.geojson'));window.dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));}''',gj); pg.wait_for_timeout(4000)
    print('places loaded:', pg.evaluate("AE_EGG_HOST.getPlaces().length"))
    data=base64.b64encode(open('/tmp/big.osm.pbf','rb').read()).decode()
    t0=time.time()
    pg.evaluate('''async (b64)=>{const bin=atob(b64),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);const dt=new DataTransfer();dt.items.add(new File([u],'big.osm.pbf'));window.dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));}''',data)
    pg.wait_for_function("Earth3D.debug.osm.count>0",timeout=120000); dt=time.time()-t0
    print('buildings', pg.evaluate("Earth3D.debug.osm.count"), 'wall time %.1fs'%dt)
    print([l for l in logs if '[earth3d]' in l or 'worker' in l])
    print('errors',errs[:3]); b.close()
