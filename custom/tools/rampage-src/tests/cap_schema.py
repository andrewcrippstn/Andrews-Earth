import asyncio, json
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg=await b.new_page()
        await pg.goto('http://localhost:8123/blank.html')
        r=await pg.evaluate("""()=>new Promise((res)=>{const f=document.createElement('iframe');f.style.cssText='width:800px;height:600px';
          addEventListener('message',e=>{if(e.data&&e.data.hr&&e.data.type==='schema')res(e.data)});
          f.src='/hobart-rampage/rampage-engine.html?embed=1';document.body.appendChild(f)})""")
        json.dump(r,open('/home/claude/work/egg/schema.json','w'))
        print(len(r['groups']),'groups', len(json.dumps(r)),'bytes', r['quality'], list(r['presets'])[:2])
        await b.close()
asyncio.run(main())
