from e3dboot import *
import base64
ok=True
def check(n,c,i=''):
    global ok; ok&=bool(c); print(('PASS ' if c else 'FAIL ')+n,i)
with sync_playwright() as p:
    b, pg, errs = boot(p, hgt=False)
    data = base64.b64encode(open('/tmp/test.osm.pbf','rb').read()).decode()
    pg.evaluate("""async (b64)=>{const bin=atob(b64),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);
      const f=new File([u],'melb.osm.pbf'); const dt=new DataTransfer(); dt.items.add(f);
      const ev=new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}); (document.getElementById('drop-overlay')||document.body).dispatchEvent(ev); window.dispatchEvent(ev);}""", data)
    pg.wait_for_timeout(2500)
    check('dropping an .osm.pbf loads buildings', pg.evaluate("Earth3D.debug.osm.count")==146, pg.evaluate("Earth3D.debug.osm.count"))
    # persisted: reload page and see them restored
    pg.reload(); pg.wait_for_function('window.Earth3D!==undefined'); pg.wait_for_timeout(1500)
    check('buildings restored from IndexedDB after a reload', pg.evaluate("Earth3D.debug.osm.count")==146, pg.evaluate("Earth3D.debug.osm.count"))
    # palette entries
    pg.keyboard.press('Control+KeyK'); pg.wait_for_timeout(400); pg.keyboard.type('3D view'); pg.wait_for_timeout(400)
    txt = pg.inner_text('body'); check('Ctrl+K lists the 3D commands', '3D view: switch 3D / 2D' in txt)
    pg.keyboard.press('Enter'); pg.wait_for_timeout(1500); check('palette command enters 3D', pg.evaluate("Earth3D.mode()")!='off', pg.evaluate("Earth3D.mode()"))
    print('errors', errs[:4]); print('ALL OK' if ok else 'SOME FAILED'); b.close()
