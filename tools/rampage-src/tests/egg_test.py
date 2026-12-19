import asyncio, json
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg=await b.new_page(viewport={'width':1280,'height':720}); errs=[]; reqs=[]
        pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: m.type=='error' and 'arcgis' not in m.text and 'Failed to load resource' not in m.text and errs.append(m.text))
        pg.on('request',lambda r: reqs.append(r.url))
        await pg.goto('http://localhost:8123/egg_host.html'); await pg.wait_for_timeout(500)
        # 1 cold start: no engine requests
        print('cold engine reqs', [u for u in reqs if 'rampage-engine' in u or 'three' in u])
        # 2 panel + nested nav
        await pg.evaluate("HobartRampageEgg.open()")
        print('open',await pg.evaluate("HobartRampageEgg.isOpen()"), 'page',await pg.evaluate("HobartRampageEgg.debug.page()"))
        await pg.click("[data-page=home] .hr-list >> text=Witch" if False else "text=The witch")
        print('page after nav', await pg.evaluate("HobartRampageEgg.debug.page()"))
        n=await pg.evaluate("document.querySelectorAll('[data-page=witch] input,[data-page=witch] select').length"); print('witch controls',n)
        await pg.screenshot(path='egg_witch.png')
        await pg.click("[data-page=witch] .hr-back"); print('back ->', await pg.evaluate("HobartRampageEgg.debug.page()"))
        # settings: change a value, persisted
        await pg.evaluate("(()=>{const i=document.querySelector('[data-page=home] input[type=checkbox][aria-label=\"The witch in the scene\"]');i.checked=false;i.dispatchEvent(new Event('change',{bubbles:true}))})()")
        print('vals', await pg.evaluate("JSON.stringify(HobartRampageEgg.debug.vals())"), await pg.evaluate("localStorage.getItem('ae.rampage.vals')"))
        # mayhem
        await pg.evaluate("(()=>{const i=document.getElementById('hr-may');i.value=2;i.dispatchEvent(new Event('input',{bubbles:true}))})()")
        print('mayhem vals', await pg.evaluate("JSON.stringify(HobartRampageEgg.debug.vals())"))
        await pg.evaluate("(()=>{const i=document.querySelector('[data-page=home] input[type=checkbox][aria-label=\"The witch in the scene\"]');i.checked=true;i.dispatchEvent(new Event('change',{bubbles:true}))})()")
        await pg.screenshot(path='egg_home.png')
        # 3 launch/stop x3
        for n in range(3):
            await pg.evaluate("HobartRampageEgg.launch()")
            try:
                await pg.wait_for_function("HobartRampageEgg.debug.stats() && HobartRampageEgg.debug.stats().started",timeout=150000)
            except Exception as e: print('start timeout',e)
            await pg.wait_for_timeout(1500)
            st=await pg.evaluate("JSON.stringify(HobartRampageEgg.debug.stats())")
            print('run',n,'running',await pg.evaluate("HobartRampageEgg.isRunning()"),st[:150], 'iframes',await pg.evaluate("document.querySelectorAll('iframe').length"))
            if n==0: await pg.screenshot(path='egg_run.png')
            await pg.evaluate("HobartRampageEgg.stop()")
            print('  after stop running',await pg.evaluate("HobartRampageEgg.isRunning()"),'iframes',await pg.evaluate("document.querySelectorAll('iframe,.hr-stage,canvas').length"))
        # stop during loading
        await pg.evaluate("HobartRampageEgg.launch()"); await pg.wait_for_timeout(300); await pg.evaluate("HobartRampageEgg.stop()")
        await pg.wait_for_timeout(500); print('stop-while-loading: running',await pg.evaluate("HobartRampageEgg.isRunning()"),'stage',await pg.evaluate("document.querySelectorAll('.hr-stage').length"))
        print('log',json.dumps(await pg.evaluate("__log")))
        print('ERRS',errs); await b.close()
asyncio.run(main())
