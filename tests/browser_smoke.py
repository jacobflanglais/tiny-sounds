"""Run after npm --prefix native run sync. Requires Playwright and Chromium."""
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import base64
import io
import re
import wave
import shutil
import subprocess
import tempfile
import threading

from playwright.sync_api import Error, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        del self.headers['If-Modified-Since']
        super().do_GET()


def voice_feedback(page, url):
    page.goto(url)
    tile = page.locator('.sound-tile').first
    tile.wait_for()
    page.evaluate('prefs.fullScreenFlash=false')
    rect = tile.bounding_box()
    tile.tap()
    page.wait_for_selector('.voice-on')
    assert tile.evaluate("""async tile=>{
        const levels=new Set();
        for(let n=0;n<20;n++){
            const v=Number(tile.style.getPropertyValue('--voice-level'));
            if(v>.16) levels.add(v);
            if(levels.size>1) return true;
            await new Promise(resolve=>setTimeout(resolve,50));
        }
        return false;
    }""")
    colors = tile.evaluate("""tile => ['classic','farm','ocean','dino','road','family'].map(theme=>{
        document.documentElement.dataset.theme=theme;
        return getComputedStyle(tile.querySelector('.voice-glow'),'::before').boxShadow;
    })""")
    assert 'none' not in colors and len(set(colors)) >= 5
    assert rect == tile.bounding_box()
    tile.tap()
    assert page.is_hidden('.voice-on')

    # Simulate iOS playback while keeping the same tile active through preference changes.
    page.evaluate("""()=>{
        window.localEdition=true;
        window.Capacitor={Plugins:{BoardMedia:{
            play:({id})=>new Promise(done=>{window.track=id;window.finish=done}),
            levels:async()=>({levels:{[window.track]:0.08}}),
            halt:async()=>window.finish()
        }}};
    }""")
    tile.tap()
    page.wait_for_selector('.voice-on[style*="--voice-level: 0.358"]', timeout=3000)
    page.emulate_media(reduced_motion='reduce')
    page.wait_for_selector('.voice-on', state='detached')
    assert tile.get_attribute('aria-pressed') == 'true'
    page.emulate_media(reduced_motion='no-preference')
    page.wait_for_selector('.voice-on')
    for condition in ['prefs.calmMode=true','prefs.highContrast=true',"findMode='bedtime'",'prefs.tapFeedback=false']:
        page.evaluate("()=>{"+condition+";updatePlayingClasses()}")
        assert page.is_hidden('.voice-on') and tile.get_attribute('aria-pressed') == 'true'
        page.evaluate("()=>{prefs.calmMode=prefs.highContrast=false;findMode=null;prefs.tapFeedback=true;updatePlayingClasses()}")
    tile.tap()
    page.wait_for_selector('.is-playing', state='detached')
    print('Live Web Audio, theme changes, mock iOS levels, still modes and tap to stop passed')


def check(page, url, site):
    # Install v21 in a separate tab. Its initial controller change can reload
    # the document while the next step is saving preferences.
    first = page.context.new_page()
    first.goto(url)
    # Poll outside the page so an activation reload cannot strand the waiter.
    for _ in range(150):
        try:
            if first.evaluate('navigator.serviceWorker.controller?.state === "activated"'):
                break
        except Error as error:
            if 'Execution context was destroyed' not in str(error):
                raise
        first.wait_for_timeout(200)
    else:
        raise AssertionError('The previous service worker did not activate')
    first.close()
    page.goto(url)
    page.wait_for_function('initialized && !!navigator.serviceWorker.controller')
    page.wait_for_function("document.querySelector('#offline-status').textContent.includes('Up to date') && !document.querySelector('#check-update').disabled")
    page.evaluate("prefs.calmMode=true;persistProfile()")
    page.evaluate("$('#parents').hidden=false")
    for file in Path('.').iterdir():
        if file.is_file() and file.suffix in ('.js', '.html', '.css', '.webmanifest', '.md'):
            shutil.copyfile(file, site / file.name)
    for folder in ('icons', 'vendor'):
        shutil.copytree(folder, site / folder, dirs_exist_ok=True)
    page.click('#check-update')
    page.wait_for_selector('#refresh-app')
    with page.expect_navigation():
        page.click('#refresh-app')
    page.wait_for_function('initialized && prefs.calmMode')
    version = page.locator('meta[name=app-version]').get_attribute('content')
    assert f"const VERSION = '{version}'" in Path('sw.js').read_text()
    page.context.set_offline(True)
    page.reload()
    page.wait_for_function('initialized && prefs.calmMode')
    assert page.evaluate('board.length && board[0].audio.size>0')
    page.context.set_offline(False)
    print('v21 to', version, 'and offline reload passed')


def explore_retests(p, url):
    """Exercise iOS web assets with a mock session. Speaker output needs hardware."""
    p.add_init_script("""
        Object.defineProperty(navigator, 'audioSession', {value:{type:'ambient'}});
        window.activations=0;
        window.Capacitor={Plugins:{
            ParentGate:{check:async()=>({approved:true})},
            BoardMedia:{halt:async()=>{},gain:async()=>{},preparePlayback:async()=>{window.activations++}}
        }};
    """)
    p.goto(url)
    p.wait_for_selector('#explore-activities')
    for w,h in [(320,640),(390,844),(844,390)]:
        p.set_viewport_size({'width':w,'height':h})
        p.click('#gear')
        assert p.evaluate("""()=>{
          const tip=$('#notice').getBoundingClientRect();
          const cta=$('#explore-activities').getBoundingClientRect();
          return tip.bottom<=cta.top || tip.top>=cta.bottom || tip.right<=cta.left || tip.left>=cta.right;
        }""")
    p.set_viewport_size({'width':390,'height':844})
    p.click('#explore-activities')
    p.wait_for_selector('.collections')
    def tap(action):
        p.locator('[data-do="'+action+'"]').first.tap()
    def swipe(direction):
        p.evaluate("""dir=>{
          const first=dir==='back'?2:innerWidth-2;
          const last=dir==='back'?140:innerWidth-140;
          for(const type of ['touchstart','touchend']){
             const ev=new Event(type,{bubbles:true});
             ev.touches=type==='touchstart'?[{clientX:first,clientY:180}]:[];
             ev.changedTouches=[{clientX:last,clientY:180}];
             document.querySelector('main').dispatchEvent(ev);
          }
        }""",direction)
    assert p.inner_text('.return-board')=='Play'
    assert p.evaluate("document.querySelector('nav').getBoundingClientRect().bottom===innerHeight")
    assert p.evaluate("new Set(Object.values(collections).flatMap(c=>c[2])).size===35")
    p.click('nav [href="#farm"]')
    tap('intro')
    p.wait_for_selector('[data-do=intro].playing')
    assert p.evaluate("navigator.audioSession.type==='playback' && activations===1")
    tap('intro')
    tap('sound')
    tap('intro')
    assert p.evaluate("prefs.mute && tracks.size===0 && activations===1")
    tap('sound')
    tap('animal:cow')
    tap('intro')
    p.wait_for_selector('[data-do=intro].playing')
    p.click('nav [href="#games"]')
    p.click('[href="#board/vehicles"]')
    tap('tile:airplane')
    p.wait_for_selector('[data-do="tile:airplane"].playing')
    p.click('[href="#board/everyday"]')
    tap('tile:bell')
    p.wait_for_selector('[data-do="tile:bell"].playing')
    swipe('back')
    assert p.evaluate("collection==='vehicles'")
    swipe('forward')
    assert p.evaluate("collection==='everyday'")
    p.evaluate("prefs.children[1].garden=['cow']")
    p.locator('[data-do=adultHold]').press('Enter',delay=3100)
    tap('resetGarden')
    swipe('back')
    assert p.evaluate("page==='settings' && dialog.open")
    tap('close')
    assert p.evaluate("child().garden.includes('airplane')")
    tap('resetGarden')
    tap('clearGarden')
    assert p.evaluate("!child().garden.length && child().events.airplane && prefs.children[1].garden.length===1")
    p.click('nav [href="#board/everyday"]')
    p.wait_for_selector('[data-do="tile:bell"]')
    swipe('forward')
    assert p.evaluate("collection==='everyday' && !tinyPlay.adult && !document.querySelector('#stage')")
    print('Explore playback requests, mute, collections, reset, edge swipes and hint placement passed')


def saved_bonus(p, url):
    p.goto(url)
    p.wait_for_selector('.sound-tile')
    p.evaluate("""async () => {
        const plane=TinyLibrary.createBonus('airplane',true);
        itemExtras[plane.id]={bonusKey:'airplane'};
        plane.audio=TinyLibrary.audio('bird');
        const personal=TinyLibrary.createBonus('lullaby',true);
        personal.audio=new Blob([new Uint8Array(personal.audio.size)],{type:'audio/mpeg'});
        await writeBoard([...board,plane,personal]);
    }""")
    for _ in range(2):
        p.reload()
        p.wait_for_selector('.sound-tile')
        assert p.evaluate("""async () => {
            const [plane,personal]=board.slice(-2);
            const saved=decodeLocal(await storedValue('board'));
            return savedBonusKey(plane)==='airplane' && savedBonusKey(personal)===null &&
                (await blobToDataURL(saved.at(-2).audio)).split(',')[1]===BONUS_SOUNDS.airplane &&
                new Uint8Array(await saved.at(-1).audio.arrayBuffer()).every(n=>n===0);
        }""")
    print('Saved Airplane repaired and same-sized personal recording preserved across relaunches')


def tile_media(p, url):
    p.goto(url)
    p.wait_for_selector('.sound-tile')
    p.evaluate("""async()=>{
         const canvas=document.createElement('canvas');canvas.width=canvas.height=400;
         const g=canvas.getContext('2d'); g.fillStyle='#fff';g.fillRect(0,0,400,400);
         g.fillStyle='#192a22';g.fillRect(90,160,220,80);
         const file=await new Promise(ok=>canvas.toBlob(ok,'image/jpeg'));
         const dad={...TinyLibrary.createBonus('whistle'),name:'Dad',emoji:'✎',photo:file};
         const pic={...dad,name:'Photo',id:crypto.randomUUID(),emoji:'A'};
         board.unshift(dad,pic);prefs.appearance='dark';prefs.theme='ocean';
        }""")
    for w, h in [(390, 844), (844, 390), (1024, 768)]:
        p.set_viewport_size({'width': w, 'height': h})
        for n in [1, 2, 4, 5, 6, 8, 9, 12]:
            result = p.evaluate("""async n=>{
            board.forEach((t,i)=>t.active=i<n);render();
            const imgs=[...document.querySelectorAll('.sound-tile img')];
            await Promise.all(imgs.map(img=>img.decode()));
            return imgs.map(img=>{ const t=img.closest('button'); return [getComputedStyle(img).objectFit,img.clientWidth===t.clientWidth,img.clientHeight===t.clientHeight] });
          }""", n)
            assert result == [['contain', True, True], ['cover', True, True]][:n], (n, w, result)
        print(w, 'fits')
    p.evaluate("board[0].photo=new Blob(['bad'],{type:'image/jpeg'});render()")
    p.wait_for_selector('.sound-tile .photo-unavailable')
    assert p.inner_text('.sound-tile .photo-unavailable') == 'D'


def shared_board(p, url):
    """Exercise the bundled SDK with isolated login and board responses."""
    import urllib.parse
    actor = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'
    owner = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
    boards = {}
    calls = []

    def route(r):
        req = r.request
        url = req.url
        body = req.post_data_json if req.method == 'POST' and '/storage/' not in url else {}
        if '/token' in url:
            assert 'auth_code' in body and len(body['code_verifier']) >= 43
            val = dict(user=dict(id=actor, email='test@example.invalid'), access_token='mock', refresh_token='test', token_type='bearer', expires_in=3600)
        elif 'tiny_sound_boards' in url:
            target = urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)['user_id'][0].split('.')[-1]
            val = [boards[target]] if target in boards else []
        elif 'tiny_editors' in url:
            val = [dict(id='one', email='parent@example.invalid', accepted=body['action'] == 'accept', owner=owner)]
        elif 'tiny_sounds_save_board' in url or 'tiny_save_shared' in url:
            target = body.get('v_user', actor)
            calls.append(target)
            val = boards[target] = dict(items=body['p_items'], revision=1 + body['p_expected_revision'], updated_at='2026-12-28T00:00:00Z')
        else:
            val = []
        r.fulfill(json=val, headers={'Access-Control-Allow-Origin': '*'})
    p.set_default_timeout(30000)
    p.route('**/*.supabase.co/**', route)
    p.on('dialog', lambda d: d.accept())
    p.goto(url)
    p.wait_for_selector('.sound-tile')
    p.click('#gear')
    assert '3 seconds' in p.inner_text('#notice')
    p.mouse.down()
    p.wait_for_selector('#gear.holding')
    assert p.is_hidden('#notice')
    p.mouse.up()
    p.evaluate('enterParentMode();window.Capacitor={Plugins:{GoogleLogin:{open:async ({challenge})=>({code:challenge})}}}')
    p.click('#open-account')
    p.click('#sync-google')

    def poll(check):
        for _ in range(120):
            if p.evaluate(check):
                return
            p.wait_for_timeout(100)
        raise Exception(check, p.text_content('#sync-error'), p.text_content('#editors-status'))
    poll('syncMeta.remoteRevision===1')
    print('Google mocked login success')
    boards[owner] = {**boards[actor], 'revision': 8}
    p.click('#editors-open')
    p.get_by_text('Accept invitation', exact=True).click()
    p.get_by_text('Open board', exact=True).click()
    poll('syncMeta.remoteRevision===8')
    p.evaluate('prefs.calmMode=true;persistProfile()')
    poll('syncMeta.remoteRevision===9')
    assert calls == [actor, owner]
    p.reload()
    p.wait_for_selector('.sound-tile')
    poll('!!syncMeta.editor')
    p.evaluate('enterParentMode()')
    p.click('#open-account')
    p.click('#editors-open')
    p.get_by_text('Open my board', exact=True).click()
    poll('syncMeta.remoteRevision===1')
    print('Shared switch, edit, reload and return passed')
    # A real conflict on one sound plus a unique recording on the device.
    boards[actor]['revision'] = 2
    boards[actor]['items'][0]['color'] = '#121212'
    p.evaluate("""async () => {
        board[0].color='#454545';
        board.push(TinyLibrary.createBonus('xylophone',false));
        await persistProfile();
    }""")
    p.wait_for_selector('#sync-conflict')
    p.click('#sync-later')
    p.click('#open-account')
    p.click('#sync-review summary')
    assert p.is_disabled('#sync-use-merge')
    p.select_option('#merge-items select','account')
    assert '26 sounds' in p.inner_text('#merge-count')
    boards[actor]['revision'] = 3
    p.click('#sync-use-merge')
    p.get_by_text('A board changed.',exact=False).wait_for()
    assert boards[actor]['revision'] == 3
    p.click('#sync-review summary')
    p.select_option('#merge-items select','account')
    p.click('#sync-use-merge')
    poll('syncMeta.remoteRevision===4 && !syncMeta.dirty')
    assert len(boards[actor]['items']) == 26
    assert boards[actor]['items'][0]['color']=='#121212'
    assert p.evaluate('''async()=> (await syncAdapter.history()).slice(0,2).map(v=>v.label)''') == ['Device before review','Synced before review']
    p.click('#undo-device')
    poll('syncMeta.remoteRevision===5 && !syncMeta.dirty')
    assert boards[actor]['items'][0]['color']=='#454545'
    print('Conflict deferral, stale decision, merge, recovery and undo passed')



def native(page, url):
    page.goto(url)
    page.wait_for_load_state("networkidle")
    page.wait_for_selector('.sound-tile')
    assert page.evaluate('window.localEdition')
    page.locator('#gear').press('Enter', delay=3200)
    page.wait_for_selector('#gate[open]')
    assert not page.evaluate("document.activeElement.id === 'answer'")
    page.tap('#answer')
    assert page.evaluate("document.activeElement.id === 'answer'")
    page.keyboard.type('00')
    page.press('#answer', 'Enter')
    page.wait_for_selector('#gate-error:not(:empty)')
    assert page.is_hidden('#parents')
    question = page.inner_text('#gate-question')
    result = str(sum(map(int, re.findall(r'\d+', question))))
    assert 3 <= int(result) <= 9
    assert page.locator('#gate-pad').count() == 0
    assert page.get_attribute('#answer', 'inputmode') == 'numeric'
    assert not page.evaluate("document.activeElement.id === 'answer'")
    page.tap('#answer')
    page.keyboard.type(result)
    assert page.input_value('#answer') == result
    page.tap('#gate-form .button')
    page.click('#tab-settings')
    page.click('#open-account')
    assert page.is_visible('#sync-login')
    page.click('#close-account')
    page.click('#open-privacy')
    page.locator('#credits', has_text='synthesized animal').wait_for(state='attached')
    assert page.evaluate('!!window.supabase && !document.querySelector("#check-update")')
    page.click('#close-privacy')
    page.click('#back')
    # Simulate the Capacitor promise separately from the legacy HTML fallback.
    page.evaluate('''() => {
        window.Capacitor = {Plugins: {ParentGate: {check: async () => ({approved: false})}}};
    }''')
    page.locator('#gear').press('Enter', delay=3200)
    assert page.is_hidden('#parents') and page.is_hidden('#gate')
    page.evaluate('''async () => {
        window.Capacitor.Plugins.ParentGate.check = async () => ({approved: 'false'});
        await requestParentAccess();
    }''')
    assert page.is_hidden('#parents')
    page.evaluate('''async () => {
        document.documentElement.classList.add('night');
        window.Capacitor.Plugins.ParentGate.check = async options => ({
            approved: options.dark === true && options.highContrast === false
        });
        await requestParentAccess();
    }''')
    assert page.is_visible('#parents') and page.is_hidden('#gate')
    # Bridge fixture uses a real decodable WAV and checks all three editor paths.
    page.evaluate("""() => {
        const calls = [];
        window.micCalls = calls;
        window.events = [];
        window.Capacitor.Plugins.BoardMedia = {
          play: async options => {
            if (!atob(options.audio).length) throw Error("Empty preview");
            events.push(options.audio===window.testAudio ? 'recording' : 'effect');
          },
          gain: async () => {},
          halt: async () => {},
          speak: async ({text}) => events.push(text),
          saveBackup: async ({json}) => {
            window.savedBoard=JSON.parse(json);
            return {saved:true};
          }
        };
        window.Capacitor.Plugins.SoundRecorder = {
          start: async ({seconds}) => calls.push(seconds),
          level: async () => ({db:-30}),
          stop: async () => ({audio:window.testAudio}),
          cancel: async () => {}
        };
        board.forEach((item,index)=>item.active=index<12);
        render();
    }""")
    audio = io.BytesIO()
    with wave.open(audio, 'wb') as wav:
        wav.setparams((1, 2, 22050, 0, 'NONE', ''))
        wav.writeframes(b'\x00\x10\x00\xf0' * 5512)
    page.evaluate("data=>window.testAudio=data", base64.b64encode(audio.getvalue()).decode())
    page.click('#tab-sounds')
    page.fill('#library-search','Xylophone')
    assert page.locator('#library-list .saved-card').count()==1
    assert page.locator('#library-list .saved-preview svg').count()==1
    page.fill('#library-search','Whistle')
    assert page.locator('#library-list .saved-preview svg').count()==1
    page.fill('#library-search','')
    assert page.locator('#library-list .bonus-tag').count()==0
    page.evaluate("""() => {
        prefs.chordMode=true;
        const bridge=window.Capacitor.Plugins.BoardMedia;
        window.originalPreview=bridge.play;
        window.activePreviews=new Map();
        bridge.play=({id})=>new Promise(done=>activePreviews.set(id,done));
        bridge.halt=async()=>{for(const done of activePreviews.values())done();activePreviews.clear()};
    }""")
    page.click('[aria-label="Preview Puppy"]')
    page.click('[aria-label="Preview Kitty"]')
    assert page.evaluate('activePreviews.size===1')
    page.evaluate('() => {stopSound();prefs.chordMode=false;window.Capacitor.Plugins.BoardMedia.play=originalPreview;}')
    page.click('#tab-settings')
    assert page.is_disabled('#pref-spoken-labels')
    page.click('#try-label')
    assert page.evaluate("events.join() === 'Puppy,effect'")
    page.check('#pref-tts-fallback')
    page.select_option('#pref-spoken-labels','after')
    page.click('#try-label')
    assert page.evaluate("events.slice(-2).join() === 'effect,Puppy'")
    page.select_option('#pref-spoken-labels','off')
    page.click('#add')
    assert page.is_hidden('#import-start')
    page.click('#import-options summary')
    assert page.is_visible('#import-start')
    page.click('#import-options summary')
    page.fill('#name', 'steam train')
    assert page.locator('#emoji-input').evaluate('el=>getComputedStyle(el).webkitTextFillColor') == 'rgb(34, 59, 48)'
    page.fill('#emoji-input','goose')
    assert page.input_value('#emoji-input') == 'GOO'
    page.fill('#emoji-input','')
    for picker in ['clip-file', 'photo-file', 'camera-file']:
        page.dispatch_event('#'+picker, 'cancel', {'bubbles': True})
        assert page.is_visible('#editor') and page.input_value('#name') == 'Steam Train'
    page.click('[aria-label="Music"].emoji-choice')
    assert page.is_visible('#photo-preview .tile-symbol')
    page.click('#draw-icon summary')
    page.tap('#sketch')
    page.click('#use-sketch')
    page.wait_for_selector('#clear-photo')
    assert page.is_hidden('#icon-options')
    assert page.is_visible('#color-options')
    page.locator('.color-swatch').first.click()
    assert page.is_visible('#photo-preview img.ink-layer')
    page.click('#clear-photo')
    assert page.input_value('#emoji-input') == ''
    page.fill('#emoji-input', '🚂')
    for button in ['#record', '#record-extra', '#record-label-clip']:
        page.click(button)
        page.wait_for_selector(button+'.recording, '+button+'.recording-active')
        assert page.is_visible('#record-meter')
        page.wait_for_selector(button+' .voice-ring path[d]')
        assert page.locator('.voice-ring').count() == 1
        page.click(button)
        page.wait_for_selector('#save:enabled')
        assert page.is_hidden('#record-meter')
        assert page.locator('.voice-ring').count() == 0
    page.click('#preview')
    page.wait_for_selector('#preview:not([data-playing])')
    page.click('#preview-label-clip')
    page.wait_for_selector('#preview-label-clip:not([data-playing])')
    assert page.evaluate("events.slice(-2).join() === 'recording,recording'")
    assert page.evaluate('micCalls') == [15, 15, 5]
    assert page.evaluate('!!draft.audio && draftExtras.extraClips.length===1 && !!draftExtras.spokenLabel')
    page.click('[aria-label="Adjust variation 1"]')
    page.locator('.variation-tools input').first.fill('0.2')
    page.locator('.variation-tools input').first.dispatch_event('change')
    assert page.evaluate('async () => Math.abs((await decodeBlob(draftExtras.extraClips[0].audio)).duration - 0.4) < 0.002')
    page.check('#editor-active')
    page.select_option('#editor-replace', index=1)
    page.click('#save')
    page.wait_for_selector('#editor', state='hidden')
    assert page.evaluate("activeItems().length===12 && activeItems()[0].name==='Steam Train' && board.some(i=>i.name==='Puppy' && !i.active)")
    page.click('#tab-sounds')
    star = '[aria-label="Favorite Steam Train"]'
    page.click(star)
    page.wait_for_selector(star+'[aria-pressed=true]:enabled')
    assert page.evaluate('prefs.favorites.includes(activeItems()[0].id)')
    page.click('#tab-settings')
    page.click('#export-board')
    page.get_by_text('Backup saved. Keep the file private.', exact=True).wait_for()
    assert page.evaluate("savedBoard.items.find(i=>i.name==='Steam Train').audio.dataUrl.startsWith('data:audio/wav')")
    page.evaluate("window.Capacitor.Plugins.BoardMedia.saveBackup=async()=>({saved:false})")
    page.click('#export-board')
    page.get_by_text('Cancelled. No backup saved.', exact=True).wait_for()
    page.uncheck('#pref-gate')
    page.select_option('#pref-bedtime','5')
    assert page.evaluate('bedtimeEndsAt===0')
    page.click('#bedtime-play')
    page.evaluate('bedtimeEndsAt=Date.now()-1')
    page.get_by_text('Good night', exact=True).wait_for()
    page.locator('.sound-tile').first.tap()
    assert page.evaluate("targetOutputGain()===0 && activeSources.size===0 && findMode==='bedtime'")
    page.reload()
    page.wait_for_selector('.sound-tile')
    assert page.evaluate("!gateSetting.checked && activeItems()[0].name==='Steam Train'")
    page.evaluate('''async () => {
        enterParentMode();
        const previous = board;
        await document.querySelector('#shuffle').onclick();
        if (board === previous) throw Error("Shuffle failed");
        for (const tile of activeItems()) {
            await playSound(tile,{skipLabels:true,forceMain:true,waitForEnd:true,maxSeconds:0.15});
            if (document.querySelector('#notice').textContent.includes('Could not play')) throw Error(tile.name);
        }
    }''')
    page.click('#tab-sounds')
    assert page.get_attribute(star,'aria-pressed') == 'true'
    page.click(star)
    page.wait_for_selector(star+'[aria-pressed=false]:enabled')
    page.click('[aria-label="More actions for Steam Train"]')
    page.click('#sound-delete')
    page.click('#confirm-delete')
    page.wait_for_selector('#delete-dialog',state='hidden')
    page.reload()
    page.wait_for_selector('.sound-tile')
    assert page.evaluate("!board.some(i=>i.name==='Steam Train')")
    assert page.evaluate('''async () => {
        const [entry]=await syncAdapter.history();
        await syncAdapter.restore(entry.key);
        const train=board.find(i=>i.name==='Steam Train');
        return train.audio instanceof Blob && extrasFor(train).spokenLabel instanceof Blob && !prefs.favorites.includes(train.id);
    }''')
    print('Save, star, unstar, variation trim, delete, persistence and restore passed')
    print('Device voice, label timing, recording playback, export, cancel and shuffle passed')
    print('Picker cancellation, icon creation, recording bridge, swap, quiet ending and gate persistence passed')
    page.reload()
    page.wait_for_selector('#explore-activities')
    for w,h in [(320,650),(390,844),(844,390),(1024,768)]:
        page.set_viewport_size({'width':w,'height':h})
        assert page.evaluate('''()=>{
          const button=document.querySelector('#explore-activities').getBoundingClientRect();
          return [...document.querySelectorAll('#gear,.sound-tile')].every(el=>{
            const rect=el.getBoundingClientRect();
            return rect.right<=button.left || rect.left>=button.right || rect.bottom<=button.top || rect.top>=button.bottom
          })
        }'''),(w,h)
    page.evaluate('prefs.maxVolume=.35; prefs.calmMode=true')
    page.click('#explore-activities')
    page.wait_for_selector('.return-board')
    assert page.evaluate("page==='games' && activityCap===.35 && activityQuiet() && !!window.tinyPlay")
    page.click('nav a[href="#farm"]')
    gear = page.locator('[data-do="adultHold"]')
    assert page.locator('nav a').all_text_contents() == ['Farm','Activities','Garden']
    assert not page.locator('[data-do^="chooseSounds"],[data-do="voices"]').count()
    gear.tap()
    assert 'Hold for 3' in page.inner_text('#notice')
    for name in ['settings','family']:
        page.evaluate("name=>{history.replaceState(null,'','#'+name);route()}", name)
        assert page.evaluate("page==='farm' && !tinyPlay.adult")
    page.evaluate("location.hash='who'")
    page.wait_for_selector('main h1:has-text("Who")')
    assert not page.locator('[data-do="guest"],[data-do="add"]').count()
    page.click('nav a[href="#farm"]')
    page.wait_for_selector('.scene')
    gear.press('Enter',delay=3100)
    page.wait_for_selector('#stage')
    assert page.evaluate('tinyPlay.adult')
    page.click('[data-do="chooseSounds:farm"]')
    for key in ['xylophone','whistle']:
        assert page.locator('[data-do="pick:'+key+'"] svg').count()==1
    page.click('[data-do="close"]')
    page.click('nav a[href="#family"]')
    page.wait_for_selector('[data-do="guest"]')
    page.click('nav a[href="#farm"]')
    page.wait_for_selector('.scene')
    assert page.evaluate('!tinyPlay.adult')
    page.click('.return-board')
    page.wait_for_selector('#explore-activities')
    page.locator('#gear').press('Enter',delay=3100)
    page.click('#tab-settings')
    page.click('#activity-settings')
    page.wait_for_selector('#stage')
    page.reload()
    page.wait_for_selector('[data-do="adultHold"]')
    assert page.evaluate("page==='games' && !tinyPlay.adult")
    page.evaluate('''() => {
        tinyPlay.limits.gate = true;
        window.Capacitor = {Plugins:{ParentGate:{check:async()=>({approved:false})}}};
    }''')
    gear.click(delay=3100)
    assert page.evaluate('!tinyPlay.adult')
    page.evaluate('window.Capacitor.Plugins.ParentGate.check=async()=>({approved:true})')
    gear.click(delay=3100)
    page.wait_for_selector('#stage')
    page.evaluate('''() => {
        Object.defineProperty(document,'hidden',{value:true,configurable:true});
        document.dispatchEvent(new Event('visibilitychange'));
        delete document.hidden;
    }''')
    assert page.evaluate("page==='games' && !tinyPlay.adult")
    page.click('.return-board')
    page.wait_for_selector('#explore-activities')
    assert page.evaluate("board.some(item=>item.name==='Steam Train')")
    print('Unified board, Explore, activity volume, instrument art, return and persistence passed')
    print('Packaged UI, parental challenge, native bridge mock, backups panel and credits passed')


with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    root = Path(tmp)
    site = root / 'app'
    site.mkdir()
    subprocess.run(['git', 'archive', '2a30975', '-o', str(root/'base.tar')], check=True)
    shutil.unpack_archive(root/'base.tar', site)
    shutil.copytree('native/www', root/'local')
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=tmp))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{server.server_port}'
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
    errors = []
    for test, args in [(explore_retests, (base+'/local/',)), (saved_bonus, (base+'/local/',)), (voice_feedback, (base+'/local/',)), (check, (base+'/app/', site)), (native, (base+'/local/',)), (shared_board, (base+'/local/',)), (tile_media, (base+'/local/',))]:
        context = browser.new_context(has_touch=True, viewport={'width': 390, 'height': 844})
        tab = context.new_page()
        tab.on('pageerror', lambda err: errors.append(str(err)))
        test(tab, *args)
        context.close()
    browser.close()
    server.shutdown()
    assert not errors, errors
