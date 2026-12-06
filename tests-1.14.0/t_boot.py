from e3dboot import *
with sync_playwright() as p:
    b, pg, errs = boot(p)
    print('rail btn', pg.locator('.rail-btn[data-subrail="3d"]').count(), 'toggle', pg.locator('#e3d-toggle').count(), 'compass', pg.locator('#e3d-compass').count())
    pg.screenshot(path='/tmp/s_2d.png')
    print('errors', errs)
    b.close()
