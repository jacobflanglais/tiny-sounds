"""One-time upgrade for v27 exports. Run from the repo or the packaged Python app."""
from hashlib import sha256
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
from zipfile import ZipFile

ORIGINAL = '738b9b96bb71d34d80cd8c1183cf7f8f6f2e789c64e46fb5fe6777a35ae12dfd'
V273 = '6738098dac834c7e5e2f2d338088d20f60c59ae049b032689aefb051cecc47ad'


def upgrade(folder, source):
    project = next((folder / sub for sub in ['ios/App', 'App', '.', '..']
                    if (folder / sub / 'App.xcodeproj/project.pbxproj').is_file()), None)
    if not project:
        raise SystemExit('Choose the Tiny Sounds project folder containing ios.')
    scene = project / 'App/SceneDelegate.swift'
    old = scene.read_bytes()
    new = (source / 'ios/App/App/SceneDelegate.swift').read_bytes()
    if scene.is_symlink() or (old != new and sha256(old).hexdigest() not in (ORIGINAL, V273)):
        raise SystemExit('SceneDelegate.swift has local edits. No files changed.')
    # The original auto-updater only manages web content. Reuse it unchanged.
    install = runpy.run_path(str(source / 'TinySounds.py'))['install']
    project = install(project)
    if old != new:
        name = 'SceneDelegate.v27.3.swift' if sha256(old).hexdigest() == V273 else 'SceneDelegate.before-keyboard.swift'
        backup = project / '.tiny-sounds' / name
        if not backup.exists():
            backup.write_bytes(old)
        with tempfile.NamedTemporaryFile(dir=scene.parent, delete=False) as handle:
            handle.write(new)
        Path(handle.name).replace(scene)
    return project


def main():
    folder = Path(subprocess.check_output(['osascript', '-e',
        'POSIX path of (choose folder with prompt "Choose the existing Tiny Sounds folder containing ios")'],
        text=True).strip())
    if sys.argv[0].endswith('.pyz'):
        with tempfile.TemporaryDirectory() as temp, ZipFile(sys.argv[0]) as archive:
            for name in ['TinySounds.py', 'ios/App/App/SceneDelegate.swift']:
                archive.extract(name, temp)
            project = upgrade(folder, Path(temp))
    else:
        project = upgrade(folder, Path(__file__).resolve().parent)
    print('Keyboard update installed. Select Tiny Sounds Auto and press Command-R.')
    subprocess.run(['open', str(project/'App.xcodeproj')], check=True)


if __name__ == '__main__':
    main()
