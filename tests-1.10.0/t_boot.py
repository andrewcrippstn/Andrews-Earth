from aeboot110 import App
with App() as a:
    p = a.page
    print('errors', a.errors[:5]); print('console', [l for l in a.logs if 'ERR_FAILED' not in l][:5])
    print('eggs', p.evaluate("[!!window.DinoTracker,!!window.SkyDogfight,!!window.CarEgg,!!window.DinoEgg&&typeof DinoEgg.dieAll]"))
    print('lasso btn', p.locator('#tool-lasso').count(), 'sel btn', p.locator('#hdr-selection').count())
    p.screenshot(path='/tmp/boot.png')
