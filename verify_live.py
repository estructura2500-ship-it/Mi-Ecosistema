from playwright.sync_api import sync_playwright
import time
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="chromium")
    p=browser.new_page(viewport={"width":393,"height":840})
    p.on("pageerror",lambda err:print("JS error",err))
    p.set_default_timeout(9500)
    base='https://estructura2500-ship-it.github.io/Mi-Ecosistema/ecosistema-personal/'
    for i in range(14):
        resp=p.goto(base+'apps/orbita/?v='+str(time.time_ns()),wait_until="domcontentloaded")
        if resp.ok and p.locator('#cloudLabel').count():break
        print('Pages',resp.status)
        time.sleep(10)
    p.wait_for_selector('.libraryBar')
    p.goto(base+'?v='+str(time.time_ns()),wait_until='domcontentloaded')
    p.wait_for_selector('a[href="./apps/orbita/"]',state="attached")
    print("portal OK")
    p.goto(base+'apps/orbita/',wait_until="domcontentloaded")
    p.click(".libraryBar [data-action=add]")
    p.fill("input[name=title]","Test de YouTube")
    p.fill("input[name=url]","https://www.youtube.com/watch?v=M7lc1UVf-VE")
    p.click("#edit-form button[type=submit]")
    p.click('.playLink')
    p.wait_for_selector('#stage iframe')
    print("player OK")
    p.wait_for_timeout(8500)
    print("player result",p.locator('#stage').inner_text()[:150],len(p.frames))
    if len(p.frames)>1:
        print("YouTube embed",p.frames[1].locator('body').inner_text(timeout=3000)[:200])
    p.goto(base+'apps/pulso/index.html#orbita=Entrenamiento&min=12',wait_until="domcontentloaded")
    if p.locator('#oc-form').count():
        print("pulso",p.locator('#oc-form [name=duration]').input_value(),p.locator('#oc-form [name=choice]').input_value())
    browser.close()
