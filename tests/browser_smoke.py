"""Run after npm --prefix native run sync. Requires Playwright and Chromium."""
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import threading

from playwright.sync_api import sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        del self.headers['If-Modified-Since']
        super().do_GET()


def check(page, url, site):
    # Install v21 in a separate tab. Its initial controller change can reload
    # the document while the next step is saving preferences.
    first = page.context.new_page()
    first.goto(url)
    first.wait_for_function('navigator.serviceWorker.controller?.state === "activated"')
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
    assert page.locator('#gate-pad').count() == 0
    assert page.get_attribute('#answer', 'inputmode') == 'numeric'
    assert not page.evaluate("document.activeElement.id === 'answer'")
    page.tap('#answer')
    page.keyboard.type(result)
    assert page.input_value('#answer') == result
    page.tap('#gate-form .button')
    page.click('#open-account')
    assert page.is_hidden('#sync-login')
    page.click('#close-account')
    page.click('#open-privacy')
    page.locator('#credits', has_text='synthesized animal').wait_for(state='attached')
    assert page.evaluate('!window.supabase && !document.querySelector("#check-update")')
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
    for test, args in [(check, (base+'/app/', site)), (native, (base+'/local/',))]:
        context = browser.new_context(has_touch=True, viewport={'width': 390, 'height': 844})
        tab = context.new_page()
        tab.on('pageerror', lambda err: errors.append(str(err)))
        test(tab, *args)
        context.close()
    browser.close()
    server.shutdown()
    assert not errors, errors
