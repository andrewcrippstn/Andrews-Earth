from playwright.sync_api import sync_playwright
M=open('/home/claude/proj/sky-egg/sky-models.js').read()
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(); pg.set_content('<canvas id=c width=1400 height=900></canvas>'); pg.add_script_tag(content=M)
    for px in (30,60,120):
        r=pg.evaluate("""px=>{const SM=SkyModels,g=c.getContext('2d'),keys=['spit','bf109','hurricane','p40b','zero','b5n','g4m','bf110','kitty'].filter(k=>SM.MODELS[k]);const B=SM.basisOf(1,.1,.6);
        const t0=performance.now();let n=0;for(let f=0;f<20;f++){g.clearRect(0,0,1400,900);for(let i=0;i<9;i++){const k=keys[i%keys.length];SM.shadowPlane(g,k,B,px,o=>[100+i*100+o[0],100-o[1]],.28);SM.renderPlane(g,k,B,px,o=>[100+i*100+o[0],100-o[1],o[2]],()=>[0,0,1],{px,prop:f});n++}}
        return [(performance.now()-t0)/n, keys.length]}""",px)
        print('px',px,'ms per plane',round(r[0],2),'models',r[1])
    b.close()
