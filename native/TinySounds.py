"""Package the offline edition or connect an existing Xcode export to main.

Uses only Python 3.9+ and Git, included with Xcode. Downloaded source is
read as data. No remote shell commands, build tools or npm hooks run on Mac.
"""
import base64
import filecmp
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

REPO = 'https://github.com/jacobflanglais/tiny-sounds.git'
FILES = ('app.js', 'catalog.js', 'bonus-sounds.js', 'board-sync.js', 'profiles.js',
         'learning.js', 'clip-tools.js', 'styles.css', 'design.css',
         'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
         'icons/apple-touch-icon.png')
CSP = """<head>
  <meta http-equiv="Content-Security-Policy" content="default-src 'self' data: blob:; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; form-action 'none'">"""


def package(read, dest):
    """Use the same offline transformation for npm sync and the Xcode scheme."""
    page = read('index.html').decode()
    page = re.sub(r'  <script src="\./(?:vendor/supabase|sync-config|sync|family|updates)\.js" defer></script>\n', '', page)
    page = re.sub(r'<dialog id="family".*?</dialog>', '<dialog id="family"></dialog>', page, flags=re.S)
    page = re.sub(r'<form id="sync-login".*?(?=<div id="history-controls")',
                  '<div id="sync-login" hidden></div><div id="sync-connected" hidden></div><div id="sync-recovery" hidden></div>', page, flags=re.S)
    page = re.sub(r'<p class="web-only">.*?</p>| · <button id="check-update".*?</button>', '', page)
    for old, new in [
        ('<head>', CSP),
        ('  <link rel="manifest" href="./manifest.webmanifest">', ''),
        ('  <script src="./app.js"', '  <script src="./local.js" defer></script>\n  <script src="./app.js"'),
        ('Account &amp; sync', 'Device backups'), ('Account & sync', 'Device backups'),
        ('id="sync-badge">Account', 'id="sync-badge">Backups'),
        ('Sign in to carry your buttons between devices.', 'Backups stay on this device. Use Modes to export a file.'),
        ('id="print-cards"', 'id="print-cards" hidden'),
        ('Export, import & print', 'Export & import'),
        (' — or print matching cut-out cards', ''), ('especially when syncing', 'for privacy')
    ]:
        page = page.replace(old, new)
    version = re.search(r'name="app-version" content="(v[\d.]+)"', page)
    if not version or CSP not in page or './local.js' not in page or 'supabase' in page or 'id="check-update"' in page:
        raise ValueError('Unrecognized app layout. Update the Xcode export.')
    files = {name: read(name) for name in FILES}
    files['local.js'] = read('native/local.js')
    files['index.html'] = page.encode()
    # The web Monkey excerpt has no documented App Store redistribution grant.
    monkey = base64.b64encode(read('native/monkey.mp3'))
    bank, count = re.subn(b'"monkey":"[^"]+"', b'"monkey":"' + monkey + b'"', read('demo-sounds.js'))
    if count != 1 or not monkey:
        raise ValueError('Missing native sound replacement')
    files['demo-sounds.js'] = bank
    credits = re.sub(r'; Monkey uses [^.]+\.', '.', read('SOUND-CREDITS.md').decode())
    files['SOUND-CREDITS.md'] = re.sub(r'^\| Monkey .*', '| Monkey | Original synthesized animal effect | Generated with native/monkey.mjs |', credits, flags=re.M).encode()
    for src in re.findall(r'(?:src|href)="([^"]+)"', page):
        if not src.startswith('./') or src[2:] not in files:
            raise ValueError('Missing local asset ' + src)
    for name, data in files.items():
        if not data:
            raise ValueError('Empty file ' + name)
        path = dest / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    return version[1]


def sync(project, repo=REPO):
    public = project / 'App/public'
    if not (public/'index.html').is_file() or public.is_symlink() or project.joinpath('App').is_symlink():
        raise ValueError('Missing Tiny Sounds public folder')
    cache = project / '.tiny-sounds'
    cache.mkdir(exist_ok=True)
    gitdir = cache / 'source.git'

    def git(*args):
        return subprocess.check_output(['git', *args], cwd=cache, timeout=25,
            env={**os.environ, 'GIT_TERMINAL_PROMPT': '0'}).strip()

    git('init', '--bare', '--quiet', str(gitdir))
    options = ('--git-dir=' + str(gitdir),)
    git(*options, 'fetch', '--quiet', '--no-tags', '--depth=1', repo, 'refs/heads/main')
    revision = git(*options, 'rev-parse', 'FETCH_HEAD').decode()

    def read(name):
        return subprocess.check_output(['git', *options, 'cat-file', 'blob', revision + ':' + name], cwd=cache)

    if read('native/TinySounds.py') != Path(__file__).read_bytes():
        raise ValueError('Packaging changed. Reinstall the latest TinySounds.py.')
    with tempfile.TemporaryDirectory(dir=cache) as work:
        stage = Path(work) / 'public'
        version = package(read, stage)
        for name in ('cordova.js', 'cordova_plugins.js'):
            if (public/name).is_file():
                shutil.copyfile(public/name, stage/name)
        if any(not (public/f.relative_to(stage)).is_file() or
               not filecmp.cmp(f, public/f.relative_to(stage), shallow=False)
               for f in stage.rglob('*') if f.is_file()):
            original = cache / 'original'
            backup = original if not original.exists() else Path(work) / 'previous'
            public.rename(backup)
            try:
                stage.rename(public)
            except BaseException:
                backup.rename(public)
                raise
    message = 'Tiny Sounds ' + version + ' from main ' + revision[:10]
    (cache/'last-sync.txt').write_text(message + '\n')
    print(message)


TARGET = '<BuildableReference BuildableIdentifier="primary" BlueprintIdentifier="504EC3031FED79650016851F" BuildableName="App.app" BlueprintName="App" ReferencedContainer="container:App.xcodeproj"/>'
SCHEME = f"""<?xml version="1.0" encoding="UTF-8"?>
<Scheme version="1.7">
  <BuildAction parallelizeBuildables="YES" buildImplicitDependencies="YES">
    <PreActions>
      <ExecutionAction ActionType="Xcode.IDEStandardExecutionActionsCore.ExecutionActionType.ShellScriptAction">
        <ActionContent title="Refresh Tiny Sounds" scriptText="if [ &quot;$CONFIGURATION&quot; = Debug ]; then /usr/bin/python3 -I &quot;$SRCROOT/TinySounds.py&quot; --sync; fi">
          <EnvironmentBuildable>{TARGET}</EnvironmentBuildable>
        </ActionContent>
      </ExecutionAction>
    </PreActions>
    <BuildActionEntries>
      <BuildActionEntry buildForTesting="YES" buildForRunning="YES" buildForProfiling="YES" buildForArchiving="YES" buildForAnalyzing="YES">{TARGET}</BuildActionEntry>
    </BuildActionEntries>
  </BuildAction>
  <TestAction buildConfiguration="Debug"/>
  <LaunchAction buildConfiguration="Debug" selectedDebuggerIdentifier="Xcode.DebuggerFoundation.Debugger.LLDB" selectedLauncherIdentifier="Xcode.DebuggerFoundation.Launcher.LLDB" launchStyle="0">
    <BuildableProductRunnable runnableDebuggingMode="0">{TARGET}</BuildableProductRunnable>
  </LaunchAction>
  <ProfileAction buildConfiguration="Release"><BuildableProductRunnable runnableDebuggingMode="0">{TARGET}</BuildableProductRunnable></ProfileAction>
  <AnalyzeAction buildConfiguration="Debug"/>
  <ArchiveAction buildConfiguration="Release" revealArchiveInOrganizer="YES"/>
</Scheme>
"""


def install(folder, repo=REPO):
    project = next((folder/sub for sub in ['ios/App', 'App', '.', '..']
                    if (folder/sub/'App.xcodeproj/project.pbxproj').is_file()), None)
    if not project or '504EC3031FED79650016851F' not in (project/'App.xcodeproj/project.pbxproj').read_text():
        raise ValueError('Choose the Tiny Sounds folder containing ios or App.xcodeproj.')
    config = json.loads((project/'App/capacitor.config.json').read_text())
    if config['appName'] != 'Tiny Sounds':
        raise ValueError('This is not Tiny Sounds.')
    sync(project, repo)
    script = project / 'TinySounds.py'
    if script.resolve() != Path(__file__).resolve():
        shutil.copyfile(__file__, script)
    scheme = project / 'App.xcodeproj/xcshareddata/xcschemes/Tiny Sounds Auto.xcscheme'
    scheme.parent.mkdir(parents=True, exist_ok=True)
    scheme.write_text(SCHEME)
    return project


if __name__ == '__main__':
    here = Path(__file__).resolve().parent
    if sys.argv[1:] == ['--package']:
        package(lambda name: (here.parent/name).read_bytes(), here/'www')
    elif sys.argv[1:] == ['--sync']:
        try:
            sync(here)
        except (OSError, ValueError, subprocess.SubprocessError) as error:
            message = 'Tiny Sounds update failed. Using the previous local files. ' + str(error)
            print('warning: ' + message, file=sys.stderr)
            subprocess.run(['osascript', '-e', 'display notification "Using the previous local files." with title "Tiny Sounds sync failed"'])
    else:
        folder = subprocess.check_output(['osascript', '-e',
            'POSIX path of (choose folder with prompt "Choose your Tiny Sounds project folder containing ios")'], text=True).strip()
        project = install(Path(folder))
        print('In Xcode select Tiny Sounds Auto and press Command-R.')
        subprocess.run(['open', str(project/'App.xcodeproj')], check=True)
