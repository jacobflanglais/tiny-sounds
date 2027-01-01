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
    visit('copy')
    tap('round')
    wait("!busy && sequence.length")
    tap('guess:'+p.evaluate("sequence[0]"))
    wait("!busy && !sequence.length")
    visit('find')
    tap('mode:name')
    tap('round')
    wait("!busy && sequence.length")
    tap('guess:'+p.evaluate("sequence[0]"))
    visit('story')
    tap('tile:cow')
    tap('replay')
    wait('tracks.size>0')
    visit('bed')
    assert p.evaluate("getComputedStyle(document.querySelector('.scene'),'::after').opacity==='0'")
    for animal in p.evaluate('friends'):
        tap('animal:'+animal)
    assert p.locator('.found').count()==6
    visit('board')
    tap('style:Emoji')
    assert p.locator('.emoji').count()==6
    visit('band')
    tap('loop:drum')
    tap('loop:piano')
    wait('tracks.size===2')
    tap('silence')
    assert p.evaluate('tracks.size===0')
    print('Discovery, garden, voice, games, bedtime and layering passed')
    if engine=='chromium':
        visit('family')
        for member in [0,1]:
            tap('member:'+str(member))
            tap('add')
            p.tap('#capture')
            p.wait_for_timeout(1100)
            p.tap('#capture')
            tap('audition')
            tap('keep')
        assert p.locator('[data-do^="remove:"]').count()==1
        visit('who')
        tap('round')
        wait('!busy && sequence.length')
        tap('guess:'+p.evaluate('sequence[0]'))
        visit('family')
        tap('remove:0')
        tap('confirm:0')
        assert p.locator('[data-do^="remove:"]').count()==0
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
