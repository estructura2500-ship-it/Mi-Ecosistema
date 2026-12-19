from playwright.sync_api import sync_playwright
with sync_playwright() as w:
 b=w.chromium.launch(channel='chromium')
 p=b.new_page(viewport=dict(width=390,height=840))
 p.set_default_timeout(6000)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 def fixture(r):
  if 'cover.jpg' in r.request.url:return r.fulfill(status=404)
  r.fulfill(content_type='text/html',headers={'Access-Control-Allow-Origin':'*'},body='<meta property="og:image" content="/cover.jpg">')
 p.route('https://example.org/**',fixture)
 p.goto('http://localhost:8091/')
 p.click('.libraryBar [data-action=add]')
 p.fill('#edit-form input[name=title]','Video externo')
 p.fill('#edit-form input[name=url]','https://example.org/watch/42')
 p.click('#edit-form button[type=submit]')
 p.wait_for_selector('.link-card')
 assert p.locator('.link-preview img').get_attribute('src')=='https://example.org/cover.jpg'
 p.click('[data-action=edit]')
 p.fill('[name=cover]','https://example.org/custom.jpg')
 p.click('#edit-form button[type=submit]')
 p.wait_for_selector('#modal-root:empty',state='attached')
 assert p.evaluate('JSON.parse(localStorage.getItem("orbita-data-v1")).items[0].previewUrl')=='https://example.org/custom.jpg'
 p.evaluate('''()=>{const d=JSON.parse(localStorage.getItem('orbita-data-v1'));d.items.push({...d.items[0],id:'old',url:'https://example.org/old',previewUrl:''});localStorage.setItem('orbita-data-v1',JSON.stringify(d))}''')
 p.reload()
 p.click('[data-action=thumbnails]')
 p.wait_for_selector('[data-action=thumbnails]:not([disabled])')
 d=p.evaluate('JSON.parse(localStorage.getItem("orbita-data-v1"))')
 assert d['items'][1]['previewUrl']=='https://example.org/cover.jpg'
 assert d['items'][0]['previewUrl']=='https://example.org/custom.jpg'
 assert not errors,errors
 print('PASS automatic external thumbnail, manual cover and old library refresh')
 response=p.request.post('https://lrwiqqkcwsizrbtytbqw.supabase.co/functions/v1/orbita-thumbnail',data={'url':'https://example.org/'})
 assert response.status==401,response.status
 print('PASS thumbnail endpoint rejects unauthenticated requests')
 b.close()

