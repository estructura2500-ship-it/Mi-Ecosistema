from playwright.sync_api import sync_playwright
from urllib.parse import urlencode
import xml.etree.ElementTree as E
ns='{http://schemas.android.com/apk/res/android}'
root=E.parse('orbita-android/AndroidManifest.xml').getroot()
hosts={x.get(ns+'host') for x in root.findall('.//data') if x.get(ns+'host')}
assert {'youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtu.be'}<=hosts
assert root.get(ns+'versionCode')=='204'
with sync_playwright() as w:
 b=w.chromium.launch(channel='chromium')
 p=b.new_page(viewport=dict(width=390,height=840))
 p.set_default_timeout(6000)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.route('https://**/*',lambda r:r.abort())
 base='http://localhost:8091/'
 links=[
 'https://youtu.be/M7lc1UVf-VE',
 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
 'https://www.youtube.com/shorts/jNQXAC9IVRw',
 'https://m.youtube.com/watch?v=9bZkp7q19f0',
 'https://youtube.com/live/aqz-KE-bpKQ',
 'https://music.youtube.com/watch?v=kJQP7kiw5Fk',
 'https://vt.tiktok.com/ZS123/',
 'https://www.instagram.com/reel/ABC123/',
 'https://www.facebook.com/share/v/ABC123/'
 ]
 for url in links:
  p.goto(base+'#'+urlencode({'open':url}))
  p.wait_for_selector('#cinema')
  if 'youtu' in url:
   assert p.locator('#stage iframe').count()==1
   assert p.locator('#stage iframe').get_attribute('src').startswith('https://www.youtube.com/embed/')
  assert p.locator('#edit-form').count()==0
  p.click('[data-vid=saveincoming]')
  p.wait_for_selector('[data-vid=saveincoming]',state='detached')
  p.click('[data-vid=end]')
 assert len(p.evaluate('JSON.parse(localStorage.getItem("orbita-data-v1")).items'))==len(links)
 p.goto(base+'#'+urlencode({'open':'https://youtube.com.evil.example/watch?v=M7lc1UVf-VE'}))
 p.wait_for_selector('.libraryBar')
 assert p.locator('#cinema').count()==0
 assert not errors,errors
 print('PASS native host declarations, YouTube links, Shorts, live, music, existing social links and saving')
 b.close()
