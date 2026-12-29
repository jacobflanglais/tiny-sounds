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
    page.goto(url)
    page.wait_for_load_state("networkidle")
    page.wait_for_function('initialized && !!navigator.serviceWorker.controller')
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
    page.wait_for_function('initialized && window.localEdition')
    page.locator('#gear').press('Enter', delay=3200)
    page.wait_for_selector('#gate[open]')
    page.fill('#answer', '0')
    page.press('#answer', 'Enter')
    page.wait_for_selector('#gate-error:not(:empty)')
    assert page.is_hidden('#parents')
    question = page.inner_text('#gate-question')
    page.fill('#answer', str(sum(map(int, re.findall(r'\d+', question)))))
    page.press('#answer', 'Enter')
    page.click('#open-account')
    assert page.is_hidden('#sync-login')
    page.click('#close-account')
    page.click('#open-privacy')
    page.wait_for_function("document.querySelector('#credits').textContent.includes('synthesized animal')")
    assert page.evaluate('!window.supabase && !document.querySelector("#check-update")')
    print('Packaged UI, parental challenge, backups panel and credits passed')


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
        tab = browser.new_page(viewport={'width': 390, 'height': 844})
        tab.on('pageerror', lambda err: errors.append(str(err)))
        test(tab, *args)
        tab.close()
    browser.close()
    server.shutdown()
    assert not errors, errors
