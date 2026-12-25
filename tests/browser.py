"""Isolated real Chromium. No traffic to YouTube unless --live is requested."""
from pathlib import Path
import os,sys,tempfile,json,time,html
from playwright.sync_api import sync_playwright
dist=Path(os.environ.get('NAWWE_DIST','dist')).resolve()
root=Path('.temp');root.mkdir(exist_ok=True)
topics=[r[1] for r in json.loads(Path('src/labels.json').read_text(encoding='utf8'))]
def cards(start,n,dom='home'):
    out=''
    for i in range(start,start+n):
        name=html.escape('Fortnite' if i<70 else topics[(i-70)%len(topics)])
        title=f'{name} | project {i}'
        if i==75:title='تحديات فورت نايت'
        if dom=='related':
            out+=f'<ytd-compact-video-renderer><a id="video-title" href="/watch?v=v{i:010d}">{title}</a><ytd-channel-name><a href="/@x{i}">Author {i}</a></ytd-channel-name></ytd-compact-video-renderer>'
        elif i%2:
            out+=f'<ytd-rich-item-renderer><yt-lockup-view-model><h3><a class="yt-lockup-metadata-view-model__title" href="/watch?v=v{i:010d}">{title}</a></h3><a href="/@maker{i}">Maker {i}</a><div class="yt-content-metadata-view-model__metadata-row">24K views · 2 days ago</div></yt-lockup-view-model></ytd-rich-item-renderer>'
        else:
            out+=f'<ytd-rich-item-renderer><a id="video-title-link" title="{title}" href="/watch?v=v{i:010d}">{title}</a><div id="channel-name"><a href="/@maker{i}">Maker {i}</a></div><div id="metadata-line"><span>32K views</span><span>1 year ago</span></div><ytd-thumbnail-overlay-time-status-renderer>8:21</ytd-thumbnail-overlay-time-status-renderer></ytd-rich-item-renderer>'
    return out
def home(start,n):
    return '<ytd-browse page-subtype="home"><ytd-rich-grid-renderer style="display:block">'+cards(start,n)+'</ytd-rich-grid-renderer></ytd-browse>'
def run(ctx):
    errors=[]
    def bind(p):
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.on('console',lambda m:print('console',m.text[:200]) if m.type=='error' else None)
        p.set_default_timeout(6000)
    ctx.on('page',bind)
    sw=ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker',timeout=12000)
    base=sw.url.rsplit('/',1)[0]+'/'
    print('browser',ctx.browser.version if ctx.browser else 'Chromium','MV3 worker started')
    p=ctx.new_page()
    if '--live' in sys.argv:
        try:
            p.goto('https://www.youtube.com/',wait_until='domcontentloaded',timeout=14000)
            p.wait_for_timeout(4500)
            print('LIVE',p.title(),p.locator('ytd-rich-grid-renderer').count(),p.locator('#nawwe-root article').count())
        except Exception as e:print('LIVE unavailable',str(e).splitlines()[0])
        return
    ctx.route('https://**/*',lambda r:r.fulfill(status=200,content_type='text/html; charset=utf-8',body='<html lang="en"><body>'+home(0,100)+'</body></html>') if r.request.url=='https://www.youtube.com/' else r.fulfill(status=200,content_type='image/svg+xml',body='<svg xmlns="http://www.w3.org/2000/svg" width="300" height="170"><rect width="300" height="170" fill="#ccc"/></svg>'))
    p.goto('https://www.youtube.com/')
    def wait(p=p,ms=520):p.wait_for_timeout(ms)
    def ids():return p.locator('#nawwe-root article').evaluate_all('(a)=>a.map(n=>n.dataset.id)')
    def click(x):x.click();wait(ms=160)
    def text(p,s):return p.get_by_text(s,exact=True).first
    def ready():p.locator('article').first.wait_for(state='visible')
    def swap(path,body):
        p.evaluate("([path,html])=>{history.pushState({},'',path); document.body.innerHTML=html; document.dispatchEvent(new Event('yt-navigate-finish'))}",[path,body]);wait(ms=850)
    wait(ms=1200)
    dash=ctx.new_page();dash.goto(base+'dashboard.html');wait()
    print('initial cards:',len(ids()),'exceptions:',errors)
    ready()
    p.screenshot(path=str(root/'feed.png'))
    assert p.locator('.cards').evaluate('el=>getComputedStyle(el).display')=='grid'
    assert len(ids())==20 and len(set(ids()))==20
    assert p.locator('ytd-rich-grid-renderer').is_hidden()
    assert p.locator('article a').first.get_attribute('href').startswith('/watch?v=')
    dash.screenshot(path=str(root/'dashboard.png'))
    pop=ctx.new_page();pop.set_viewport_size({'width':368,'height':610});pop.goto(base+'popup.html');wait()
    pop.screenshot(path=str(root/'popup.png'))
    assert pop.locator('select').count()==1
    p.bring_to_front()
    click(pop.locator('button.primary'));wait()
    assert 'Feed refreshed' in pop.locator('body').inner_text()
    print('F · native links, 20 cold-start cards, popup, dashboard OK')
    click(text(p,'YouTube'));assert p.locator('ytd-rich-grid-renderer').is_visible()
    click(text(p,'✦ Nawwe'));ready()
    click(text(p,'Balance ☷'));p.locator('select').last.select_option('3');wait()
    p.locator('select').first.select_option('1');wait()
    assert pop.locator('select').input_value()=='1'
    click(text(p,'✦ Surprise me'));ready()
    old=ids();click(text(p,'↻ Refresh recommendations'));ready();assert set(ids())!=set(old)
    print('Feed toggle, mode sync, balance, surprise, refresh OK')
    swap('/',home(150,100));ready()
    assert p.locator('#nawwe-root').count()==1
    swap('/results?search_query=Minecraft','<ytd-search>Search only</ytd-search>');assert not ids()
    swap('/watch?v=v0000000001','<div id="related">'+cards(300,24,'related')+'</div>')
    swap('/feed/subscriptions','<ytd-browse>'+cards(400,17)+'</ytd-browse>')
    swap('/',home(150,100));ready()
    def rpc(type,**kw):return dash.evaluate('(m)=>chrome.runtime.sendMessage(m)',dict(type=type,**kw))
    p.bring_to_front()
    state=rpc('get')
    print('I · replacement, SPA, related + subscriptions',state['total'])
    assert state['total']>=241 and not state['profile']
    for idx in [10,9,0,1,2,8,7,5,6,4,3]:
        print('action',idx);ready();card=p.locator('article').first
        before=card.get_attribute('data-id')
        click(card.locator('.dots'));click(card.locator('.menu button').nth(idx));wait(ms=250)
        if idx==10:assert card.locator('.explain').count()
        if idx in [7,3]:assert before not in ids()
    assert len(rpc('get')['hidden']) and len(rpc('get')['blocked'])
    print('11 feedback actions OK')
    pop.bring_to_front()
    for i in range(7):
        pop.locator('select').select_option(str(i));wait(ms=140)
        assert rpc('settings')['mode']==i
    for i in range(3):
        pop.locator('input[type=range]').nth(i).press('ArrowRight');wait(ms=390)
    assert rpc('settings')['diversity']==66
    def page(i):click(dash.locator('nav button').nth(i))
    dash.bring_to_front()
    rpc('reset',part='profile');wait()
    page(1);dash.locator('input[name=topic]').fill('Space');dash.locator('form button').click();wait()
    assert rpc('get')['profile']['Space']['pin']
    entry=dash.locator('.entry').filter(has_text='Space').first
    click(entry.get_by_text('Unpin',exact=True));click(entry.get_by_text('Pin',exact=True))
    click(entry.get_by_text('Mute 24h',exact=True));click(entry.get_by_text('Unmute',exact=True))
    click(entry.get_by_text('Just curious',exact=True));click(entry.get_by_text('End curiosity',exact=True))
    click(entry.get_by_text('Remove',exact=True));assert 'Space' not in rpc('get')['profile']
    while dash.get_by_text('Restore',exact=True).count():click(text(dash,'Restore'))
    rpc('reset',part='profile');wait()
    page(2);assert dash.locator('input[type=range]').count()==18
    for ix in range(18):
        slider=dash.locator('input[type=range]').nth(ix);slider.press('ArrowRight');wait(ms=345)
    click(dash.locator('section input[role=switch]'));assert not rpc('settings')['watched']
    page(3)
    for ix in range(6):dash.locator('input[type=range]').nth(ix).press('ArrowRight');wait(ms=345)
    click(text(dash,'History'));assert 'History' in rpc('settings')['interests']
    dash.locator('[name=focus]').fill('Fortnite');click(text(dash,'Apply'));wait()
    assert rpc('settings')['focus']=='Fortnite'
    titles=p.locator('article h3').all_text_contents()
    assert titles and all('Fortnite' in x or 'فورت نايت' in x for x in titles),titles
    print('K · focused on Fortnite, English / Arabic:',len(titles))
    dash.locator('[name=focus]').fill('');click(text(dash,'Apply'))
    dash.locator('textarea').fill('Fortnite = FNBR');click(text(dash,'Save'));wait()
    assert rpc('settings')['synonyms']=='Fortnite = FNBR'
    # Exercise actual source parsing and ingestion with offline fixtures. No host grant or key.
    def fake_source(kind,body):return dash.evaluate('(a)=>chrome.runtime.sendMessage(a)',dict(worker=True,msg=dict(type='source',kind=kind,body=body),cfg=rpc('settings')))
    assert fake_source('rss','<feed xmlns:yt="x"><entry><yt:videoId>RSS12345678</yt:videoId><title>History</title><author><name>Example</name></author></entry></feed>')['added']==1
    assert fake_source('api',json.dumps({'items':[{'id':{'videoId':'API12345678'},'snippet':{'channelTitle':'Example','title':'Electronics &amp; robotics','publishedAt':'2026-11-01T00:00:00Z'}}]}))['added']==1
    print('Offline source fixtures, profile actions, restore, scoring / limit and discovery controls OK')
    page(4)
    dash.locator('input[name=name]').fill('Test mode');click(text(dash,'Save'));wait()
    with dash.expect_download() as dl:click(text(dash,'Export'))
    dl.value.save_as(root/'settings.json')
    dash.locator('input[type=file]').set_input_files(root/'settings.json');wait()
    click(text(dash,'Apply'));click(text(dash,'Delete'))
    dash.locator('select').nth(1).select_option('dark');wait()
    dash.locator('select').nth(2).select_option('ar');wait()
    dash.locator('select').first.select_option('ar');wait()
    assert dash.locator('html').get_attribute('dir')=='rtl'
    assert p.locator('#nawwe-root section').get_attribute('dir')=='rtl'
    page(0);dash.screenshot(path=str(root/'arabic.png'))
    page(5);click(dash.locator('input[role=switch]').nth(1));click(dash.locator('input[role=switch]').nth(2));wait()
    assert not rpc('settings')['learn'] and not rpc('get')['model']
    print('7 modes, sliders, pin, focus, aliases, presets, import / export, RTL, theme, privacy OK')
    click(pop.locator('input[role=switch]'));wait()
    assert p.locator('#nawwe-root').count()==0 and p.locator('ytd-rich-grid-renderer').is_visible()
    swap('/',home(500,60));assert not ids()
    click(pop.locator('input[role=switch]'));wait();ready()
    print('J · disable, navigation while disabled, re-enable OK')
    dash.on('dialog',lambda dialog:dialog.accept())
    for i in range(3):click(dash.locator('section button').nth(i));wait(ms=240)
    click(dash.locator('.danger'));wait()
    final=rpc('get')
    assert not final['total'] and not final['profile'] and not rpc('settings')['enabled']
    assert not errors,errors
    click(pop.locator('button.plain'));wait()
    assert any(t.url==base+'dashboard.html' for t in ctx.pages)
    print('Clear local data, restore native feed, zero page exceptions OK')
with sync_playwright() as pw,tempfile.TemporaryDirectory(dir=root,ignore_cleanup_errors=True) as temp:
    exe=os.environ.get('CHROMIUM_PATH') or pw.chromium.executable_path
    if not Path(exe).exists():
        exe=str(next((Path.home()/'AppData/Local/ms-playwright').glob('chromium-*/chrome-win64/chrome.exe')))
    ctx=pw.chromium.launch_persistent_context(str(Path(temp).resolve()),headless=True,executable_path=exe,locale='en-US',args=['--disable-extensions-except='+str(dist),'--load-extension='+str(dist)])
    try:run(ctx)
    finally:ctx.close()
