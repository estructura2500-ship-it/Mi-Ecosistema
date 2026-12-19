from playwright.sync_api import sync_playwright
from urllib.parse import urlencode
with sync_playwright() as w:
 b=w.chromium.launch(channel='chromium')
 p=b.new_page(viewport=dict(width=390,height=840))
 p.set_default_timeout(6000)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.route('https://**/*',lambda r:r.abort())
 base='http://localhost:8091/'
 for url in ['https://vt.tiktok.com/ZS123/','https://vm.tiktok.com/ZS123/','https://www.tiktok.com/@test/video/123456789','https://www.instagram.com/reel/ABC123/','https://www.facebook.com/share/v/ABC123/','https://fb.watch/ABC123/']:
  p.goto(base+'#'+urlencode({'open':url}))
  p.wait_for_selector('#cinema')
  assert 'capture=' not in p.url
  assert p.locator('#edit-form').count()==0
  assert p.locator('[data-vid=saveincoming]').count()==1
  p.click('[data-vid=saveincoming]')
  p.wait_for_selector('[data-vid=saveincoming]',state='detached')
  p.click('[data-vid=end]')
  if p.locator('[data-action=modal-close]').count():p.locator('[data-action=modal-close]').first.click()
 d=p.evaluate('JSON.parse(localStorage.getItem("orbita-data-v1"))')
 assert len(d['items'])==6
 p.goto(base+'#'+urlencode({'open':'https://evil.example/?next=tiktok.com'}))
 assert p.locator('#cinema').count()==0
 p.goto(base+'#'+urlencode({'open':'https://tiktok.com.evil.example/video/1'}))
 assert p.locator('#cinema').count()==0
 assert not errors,errors
 print('PASS TikTok short/full links, Instagram and Facebook, saving incoming videos and rejecting other hosts')
 b.close()
