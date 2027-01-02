"""Run with python preview/test_preview.py from the repository root."""
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from shutil import which
from threading import Thread
from playwright.sync_api import sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass


server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as pw:
    engine=os.getenv('ENGINE','chromium')
    browser=(pw.webkit.launch() if engine=='webkit' else
        pw.chromium.launch(executable_path=which('chromium'),args=[
            '--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']))
    p=browser.new_page(has_touch=True)
    p.set_default_timeout(6000)
    errors=[]
    p.on('pageerror',lambda err:errors.append(str(err)))
    p.goto(f'http://127.0.0.1:{server.server_port}/preview/')
    def tap(action):
        p.locator('[data-do="'+action+'"]').first.tap()
    def visit(mode):
        p.evaluate("mode=>location.hash=mode",mode)
        p.wait_for_timeout(90)
    def wait(js):
        for _ in range(85):
            if p.evaluate(js):
                return
            p.wait_for_timeout(100)
        raise AssertionError((js,p.locator('main').inner_text()[:180],errors))
    for w,h in [(320,650),(390,844),(844,390),(1024,768),(1440,900)]:
        p.set_viewport_size({'width':w,'height':h})
        for name in p.evaluate('[...Object.keys(tabs),...Object.keys(activities)]'):
            visit(name)
            assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),(w,name)
    print('Layout checks passed',engine)
    p.set_viewport_size({'width':390,'height':844})
    visit('farm')
    for animal in p.evaluate('friends'):
        tap('animal:'+animal)
        wait("tracks.size>0")
    visit('garden')
    assert p.locator('.sprout').count()==6
    assert p.evaluate("getComputedStyle(document.querySelector('.sprout')).left!=='auto' ")
    tap('voices')
    for v in ['theo','willow']:
        tap('sample:'+v)
        wait("tracks.size>0")
        tap('voice:'+v)
    tap('close')
    visit('settings')
    assert p.locator('#levels').count()==1 and 'coming first' not in p.inner_text('main')
    visit('farm')
    tap('chooseSounds:farm')
    tap('pick:cow')
    tap('pick:train')
    tap('apply')
    tap('animal:train')
    wait('tracks.size>0')
    visit('copy')
    tap('round')
    wait("!busy && sequence.length")
    tap('guess:'+p.evaluate("sequence[0]"))
    wait("!busy && !sequence.length")
    visit('find')
    tap('chooseSounds:find')
    tap('pick:owl')
    tap('pick:bee')
    tap('apply')
    tap('mode:name')
    assert not p.is_visible('[data-do="guess:duck"]')
    tap('round')
    wait("!busy && sequence.length")
    tap('guess:'+p.evaluate("sequence[0]"))
    assert p.evaluate("matchList.join()==='bee,owl'")
    visit('story')
    tap('choose:17')
    tap('choose:19')
    tap('choose:24')
    assert 'apple tree' in p.inner_text('.passage')
    tap('undo')
    tap('choose:25')
    assert 'wheelbarrow' in p.inner_text('.passage')
    tap('replay')
    wait('tracks.size>0')
    assert p.locator('.chapter').count()==4 and '?' not in p.inner_text('article')
    tap('stopStory')
    assert p.evaluate('tracks.size===0') and p.locator('.chapter').count()==4
    visit('bed')
    assert p.evaluate("getComputedStyle(document.querySelector('.scene'),'::after').opacity==='0'")
    for animal in p.evaluate('friends'):
        tap('animal:'+animal)
    assert p.locator('.found').count()==6
    visit('board')
    tap('style:Emoji')
    assert p.locator('.emoji').count()==6
    tap('chooseSounds:board')
    tap('pick:airplane')
    tap('apply')
    tap('tile:airplane')
    wait('tracks.size>0')
    visit('band')
    tap('loop:drum')
    tap('loop:piano')
    wait('tracks.size===2')
    tap('silence')
    assert p.evaluate('tracks.size===0')
    print('Discovery, garden, voice, games, bedtime and layering passed')
    if engine=='chromium':
        visit('family')
        assert 'Taylor' not in p.inner_text('main') and 'Grandma' not in p.inner_text('main')
        visit('who')
        for action in ['add','guest']:
            tap(action)
            p.tap('#capture')
            p.wait_for_timeout(1100)
            p.tap('#capture')
            tap('audition')
            tap('keep')
        visit('family')
        assert p.locator('[data-do^="remove:"]').count()==2
        p.evaluate('''() => {
          window.testCalls=[];
          api={auth:{getSession:async()=>({data:{session:{user:{id:'a', email:'test@example.org'}}}})},
            rpc:async (fn,args)=>{
              testCalls.push(args.action);
              return {data:{home:'a',members:[{name:'test',id:'a'}],links:args.action==='invite'?[{id:'x',email:args.address_input,home:'a',accepted:false}]:[],messages:[],retired:[]}};
            }};
        }''')
        tap('manage')
        p.fill('#answer',p.evaluate('String(guestChallenge)'))
        tap('family-unlock')
        tap('family-invite')
        p.fill('#recipient','testing@example.org')
        tap('family-send')
        wait("document.querySelector('main').innerText.includes('Pending')")
        assert p.evaluate("group.members.length===1 && testCalls.join()==='list,invite'")
        assert p.locator('[data-do^="publish:"]').count()==1
        assert 'mailto:testing@example.org' in p.locator('dialog .mail').get_attribute('href')
        p.locator('dialog').get_by_text('Done',exact=True).tap()
        tap('family-lock')
        visit('who')
        tap('round')
        wait('!busy && sequence.length')
        tap('guess:'+p.evaluate('sequence[0]'))
        visit('family')
        tap('remove:0')
        tap('confirm:0')
        assert p.locator('[data-do^="remove:"]').count()==1
        p.evaluate("""() => {
            joining=true;
            history.replaceState(null,'',joinURL+'#family');
            api.auth.getSession=async()=>({data:{session:null}});
            api.auth.signUp=async args=>{window.redirect=args.options.emailRedirectTo;return {data:{session:null}}};
            api.auth.exchangeCodeForSession=async code=>{
                if(code!=='sample')throw Error();
                api.auth.getSession=async()=>({data:{session:{user:{id:'b',email:'testing@example.org'}}}});
                return {};
            };
            api.rpc=async(fn,args)=>({data:{home:'b',members:[],messages:[],retired:[],
              links:[{id:'x',home:'a',email:'test@example.org',accepted:args.action==='accept'}]}});
            render();
        }""")
        tap('manage')
        p.fill('#answer',p.evaluate('String(guestChallenge)'))
        tap('family-unlock')
        p.fill('#accountEmail','testing@example.org')
        p.fill('#password','example-only')
        tap('family-create')
        wait('window.redirect===joinURL')
        p.evaluate("history.replaceState(null,'',joinURL+'&code=sample');resumeInvitation()")
        assert 'code=' not in p.url and p.is_visible('#invites')
        p.once('dialog',lambda d:d.accept())
        tap('family-accept:x')
        wait("!joining && !incoming().length")
        visit('echo')
        tap('imitate')
        p.tap('#capture')
        p.wait_for_timeout(1100)
        p.tap('#capture')
        wait("!dialog.open")
        p.reload()
        assert p.evaluate('clips.length===0')
        print('In-memory recording, family roles, playback, removal and Echo passed')
    assert not errors,errors
    browser.close()
server.shutdown()
