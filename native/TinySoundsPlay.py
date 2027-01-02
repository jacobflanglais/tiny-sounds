"""Install a debug-only Play scheme alongside an existing Tiny Sounds Auto export."""
from hashlib import sha256
import importlib.util
import json
from pathlib import Path
import subprocess
import sys

# Use the known local Auto packager. Never execute code from the fetched Git tree.
AUTO_HASH = 'e774028abd3060565b3b3b36f9574b48b0e6625014602221dc6c04341ef3f54e'
ASSETS = ('index.html', 'art.js', 'choices.js', 'story.js', 'circle.js', 'preview.js', 'preview.css',
          'voice/theo-spoken.mp3', 'voice/willow-spoken.mp3',
          'voice/theo-more-spoken.mp3', 'voice/willow-more-spoken.mp3')


def package(base, read, dest):
    version = base(read, dest)
    preview = dest/'preview'
    for name in ASSETS:
        data = read('preview/' + name)
        if not data:
            raise ValueError('Empty Play asset ' + name)
        path = preview/name
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_bytes(data)
    (preview/'native.js').write_bytes(read('native/play.js'))
    entry = preview/'index.html'
    tag = '<script src="circle.js"'
    if tag not in entry.read_text():
        raise ValueError('Unrecognized Play layout')
    entry.write_text(entry.read_text().replace(tag, '<script src="native.js" defer></script>' + tag))
    board = dest/'board.html'
    home = dest/'index.html'
    anchor = '<h3>Play modes & feel</h3>'
    html = home.read_text()
    if anchor not in html:
        raise ValueError('Missing Modes heading')
    board.write_text(html.replace(anchor, anchor + '\n<a class="button dark" href="./preview/index.html">Open Play preview</a>'))
    home.write_text('<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=./preview/index.html">')
    return version + ' Play'


def packager(project):
    path = project/'TinySounds.py'
    if not path.is_file() or sha256(path.read_bytes()).hexdigest() != AUTO_HASH:
        raise ValueError('Choose a Tiny Sounds v33 project with the current Tiny Sounds Auto updater.')
    spec = importlib.util.spec_from_file_location('tiny_auto', path)
    auto = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(auto)
    # This private module instance retains Auto's atomic staging, backup and offline fallback.
    original = auto.package
    auto.package = lambda read, dest: package(original, read, dest)
    return auto


def install(folder, repo=None):
    project = next((folder/sub for sub in ('ios/App', 'App', '.', '..')
                    if (folder/sub/'App.xcodeproj/project.pbxproj').is_file()), None)
    if not project or json.loads((project/'App/capacitor.config.json').read_text())['appName'] != 'Tiny Sounds':
        raise ValueError('Choose your Tiny Sounds project folder containing ios.')
    auto = packager(project)
    auto.sync(project, repo or auto.REPO)
    scheme = project/'App.xcodeproj/xcshareddata/xcschemes/Tiny Sounds Play.xcscheme'
    scheme.parent.mkdir(parents=True, exist_ok=True)
    script = project/'TinySoundsPlay.py'
    source = Path(__file__).read_bytes()
    script.write_bytes(source)
    scheme.write_text(auto.SCHEME.replace('TinySounds.py', script.name).replace('buildForArchiving="YES"', 'buildForArchiving="NO"'))
    return project


if __name__ == '__main__':
    here = Path(__file__).resolve().parent
    if sys.argv[1:] == ['--sync']:
        try:
            packager(here).sync(here)
        except (OSError, ValueError, subprocess.SubprocessError) as error:
            print('warning: Play refresh failed. Using last local build.', error, file=sys.stderr)
            subprocess.run(['osascript', '-e', 'display notification "Using the last local build." with title "Play refresh failed"'])
    elif sys.argv[1:] == ['--package']:
        packager(here).package(lambda name: (here.parent/name).read_bytes(), here/'ios/App/App/public')
    else:
        folder = Path(sys.argv[1]) if len(sys.argv)==2 else Path(subprocess.check_output(['osascript', '-e',
            'POSIX path of (choose folder with prompt "Choose your Tiny Sounds project containing ios")'], text=True).strip())
        project = install(folder.resolve())
        print('In Xcode choose Tiny Sounds Play and press Command-R.')
        subprocess.run(['open', str(project/'App.xcodeproj')], check=True)
