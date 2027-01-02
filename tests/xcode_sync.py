"""Run with python3 tests/xcode_sync.py after npm --prefix native run sync."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET

sys.path.insert(0, str(Path('native').resolve()))
import TinySounds as auto



def test(folder):
    remote = folder/'fixture'
    remote.mkdir()

    def git(*args):
        subprocess.run(['git', *args], cwd=remote, check=True, capture_output=True)

    git('init', '-b', 'main')
    for name in (*auto.FILES, *('preview/'+asset for asset in auto.ACTIVITIES), 'native/play.js', 'index.html', 'demo-sounds.js', 'SOUND-CREDITS.md',
                 'native/TinySounds.py', 'native/local.js', 'native/navigation.js', 'native/monkey.mp3'):
        (remote/name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(name, remote/name)

    def publish():
        git('add', '.')
        git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-m', 'fixture')

    publish()
    export = folder/'Tiny Sounds v27'
    project = export/'ios/App'
    shutil.copytree('native/ios/App', project)
    pbx = project/'App.xcodeproj/project.pbxproj'
    signed = pbx.read_text().replace('com.jacobflanglais.tinysounds', 'personal.test')
    pbx.write_text(signed)
    index = project/'App/public/index.html'
    index.write_text('previous')
    schemes = project/'App.xcodeproj/xcshareddata/xcschemes'
    old = auto.SCHEME.replace(' &amp;&amp; [ -f &quot;$SRCROOT/TinySounds.py&quot; ]','')
    (schemes/'Tiny Sounds Auto.xcscheme').write_text(old)
    (schemes/'Tiny Sounds Play.xcscheme').write_text(old.replace('TinySounds.py','TinySoundsPlay.py'))
    auto.install(export, str(remote))
    assert [p.name for p in schemes.glob('Tiny Sounds*.xcscheme')]==['Tiny Sounds.xcscheme']
    assert len(list((project/'.tiny-sounds/previous-schemes').glob('*.bak')))==2
    assert (project/'.tiny-sounds/original/index.html').read_text() == 'previous'
    assert index.read_bytes() == Path('native/www/index.html').read_bytes()
    scheme = ET.parse(schemes/'Tiny Sounds.xcscheme')
    action = scheme.find('.//ActionContent').get('scriptText')
    subprocess.run(['sh', '-n', '-c', action], check=True)
    subprocess.run(['sh', '-c', action], env=dict(os.environ, CONFIGURATION='Release', SRCROOT='/missing'), check=True)
    original = index.stat().st_mtime_ns
    auto.sync(project, str(remote))
    assert index.stat().st_mtime_ns == original
    assert 'id="gear"' in index.read_text()
    assert 'explore-activities' in index.with_name('local.js').read_text()
    assert 'native.js' in (index.parent/'preview/index.html').read_text()
    for name in auto.ACTIVITIES:
        assert (index.parent/'preview'/name).stat().st_size>0
    assert not (index.parent/'preview/ios-smoke.js').exists()
    auto.sync(project,str(remote))
    assert index.read_bytes()==Path('native/www/index.html').read_bytes()
    assert (index.parent/'preview').exists()
    with (remote/'index.html').open('a') as f:
        f.write('<!-- updated -->')
    publish()
    auto.sync(project, str(remote))
    assert index.read_text().endswith('<!-- updated -->')
    (remote/'index.html').write_text('partial update')
    publish()
    for repo in (remote, folder/'offline'):
        try:
            auto.sync(project, str(repo))
        except (ValueError, subprocess.CalledProcessError):
            pass
        else:
            raise AssertionError('Expected invalid or unreachable source')
        assert index.read_text().endswith('<!-- updated -->')
    assert pbx.read_text() == signed
    assert (project/'.tiny-sounds/original/index.html').read_text() == 'previous'


with tempfile.TemporaryDirectory() as temp:
    test(Path(temp))
print('Install, scheme, no-op, update, recovery and signing checks passed')
