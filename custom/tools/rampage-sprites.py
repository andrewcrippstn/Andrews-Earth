import base64, io, json, math, sys
from playwright.sync_api import sync_playwright
from PIL import Image
M='/tmp/claude-0/-home-claude/61732598-41a5-58f0-91ec-98312230b958/scratchpad/proj/proj/hobart-rampage/models/'
N=16; S=320; ELEV=55; SS=2
JS="""
async (args) => {
  const [b64, N, S, ELEV, SS] = args; const bin = atob(b64), u = new Uint8Array(bin.length); for (let i=0;i<bin.length;i++) u[i]=bin.charCodeAt(i);
  const gl = await new Promise((res,rej)=>new THREE.GLTFLoader().parse(u.buffer,'',res,rej));
  const root = gl.scene; const box = new THREE.Box3().setFromObject(root), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
  root.position.set(-c.x, -box.min.y, -c.z); const pivot = new THREE.Group(); pivot.add(root);
  const px = S*SS, r = new THREE.WebGLRenderer({antialias:true, alpha:true, preserveDrawingBuffer:true}); r.setSize(px,px); r.setClearColor(0,0);
  r.outputEncoding = THREE.sRGBEncoding; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.1;
  const sc = new THREE.Scene(); sc.add(pivot);
  const R = 0.5*Math.hypot(sz.x, sz.y*Math.cos(ELEV*Math.PI/180)+Math.max(sz.x,sz.z)*Math.sin(ELEV*Math.PI/180), sz.z)*0.98;
  const cam = new THREE.OrthographicCamera(-R,R,R,-R,.01,1000), e = ELEV*Math.PI/180, D = 50;
  const look = new THREE.Vector3(0, sz.y*.45, 0); cam.position.set(0, look.y+Math.sin(e)*D, Math.cos(e)*D); cam.up.set(0,1,0); cam.lookAt(look); cam.updateMatrixWorld(true);
  // lights are fixed in screen space (sun from the upper left), the model turns
  sc.add(new THREE.HemisphereLight(0xe3ecff, 0x7a6a52, .95));
  const sun = new THREE.DirectionalLight(0xfff1da, 2.3); sun.position.set(-6, 9, 1); sc.add(sun);
  const fill = new THREE.DirectionalLight(0xc6d8ff, .55); fill.position.set(6, 3, 6); sc.add(fill);
  const a0 = new THREE.Vector3(0,0,0).project(cam); const anchor = [(a0.x*.5+.5)*S, (1-(a0.y*.5+.5))*S];
  const out = [];
  for (let k=0;k<N;k++){ const a = k*2*Math.PI/N; pivot.rotation.y = Math.PI - a; r.render(sc, cam); out.push(r.domElement.toDataURL('image/png')); }
  return {frames: out, R, ppu: S/(2*R), hUnits: sz.y, anchor};
}
"""
def run(name, pg):
    b64=open(M+name+'.glb.js').read().split('="',1)[1].rsplit('"',1)[0]
    o=pg.evaluate(JS,[b64,N,S,ELEV,SS]); fr=[]
    for u in o['frames']:
        im=Image.open(io.BytesIO(base64.b64decode(u.split(',')[1]))).convert('RGBA').resize((S,S),Image.LANCZOS)
        fr.append(im)
    return fr,{k:o[k] for k in ('R','ppu','hUnits','anchor')}
if __name__=='__main__':
    names=sys.argv[1:] or ['dragon','witch','gruffalo','stickman']
    res={}
    with sync_playwright() as p:
        br=p.chromium.launch(args=['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader'])
        pg=br.new_page(); pg.goto('file:///tmp/spr/p.html'); pg.wait_for_function('()=>typeof THREE!=="undefined" && !!THREE.GLTFLoader')
        for n in names:
            fr,meta=run(n,pg); res[n]=meta; print(n,meta)
            # strip sheet: N frames in a 4x4 grid for inspection and for embedding
            sheet=Image.new('RGBA',(S*4,S*4))
            for i,im in enumerate(fr): sheet.alpha_composite(im,((i%4)*S,(i//4)*S))
            sheet.save(f'/tmp/spr/{n}_sheet.png'); sheet.save(f'/tmp/spr/{n}_sheet.webp','WEBP',quality=90,method=6)
        br.close()
    json.dump(res,open('/tmp/spr/meta.json','w'))
