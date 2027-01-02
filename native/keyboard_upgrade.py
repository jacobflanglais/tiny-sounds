"""One-time upgrade for v27 through v34.2 exports. Run from the repo or the packaged Python app."""
from hashlib import sha256
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
from zipfile import ZipFile

ORIGINAL = '738b9b96bb71d34d80cd8c1183cf7f8f6f2e789c64e46fb5fe6777a35ae12dfd'
V273 = '6738098dac834c7e5e2f2d338088d20f60c59ae049b032689aefb051cecc47ad'
V274 = '836f8f6b76cd3fce1c94802b086f8d27b6e450675023994a7205f4d3253a4a6d'
V342 = '621d6bb2d6325e4d3afd0da77350722711521247be8c2c661a7f19c3880b4211'
V32 = '80d445e2bd3f1595e7cc036b0e11a5071482d603d9479f6251386d2d777ed153'
V31 = '2099a54889f1047c88c111288f0b30cf8daf258c09bb2d6a996c62e33f0491d7'
V30 = '55d432de135d39bb21b87e88da11ff9dbf2c747330f226260b430eaec42ca198'
V28 = '5e4e6ab3ab9009cb06d4e1d81b390d4062c9d1139445882aa6cb32b51e4d7dd8'


def upgrade(folder, source):
    project = next((folder / sub for sub in ['ios/App', 'App', '.', '..']
                    if (folder / sub / 'App.xcodeproj/project.pbxproj').is_file()), None)
    if not project:
        raise SystemExit('Choose the Tiny Sounds project folder containing ios.')
    scene = project / 'App/SceneDelegate.swift'
    old = scene.read_bytes()
    new = (source / 'ios/App/App/SceneDelegate.swift').read_bytes()
    if scene.is_symlink() or (old != new and sha256(old).hexdigest() not in (ORIGINAL, V273, V274, V28, V30, V31, V32, V342)):
        raise SystemExit('SceneDelegate.swift has local edits. No files changed.')
    manifest = project / 'App/PrivacyInfo.xcprivacy'
    previous = manifest.read_bytes()
    updated = (source / 'ios/App/App/PrivacyInfo.xcprivacy').read_bytes()
    if manifest.is_symlink() or (previous != updated and sha256(previous).hexdigest() !=
                                 '37f23fa7aabe84ee3c9a1f162c2c036612e5142aa6e3ce1dfc711161572d3131'):
        raise SystemExit('PrivacyInfo.xcprivacy has local edits. No files changed.')
    install = runpy.run_path(str(source / 'TinySounds.py'))['install']
    project = install(project)
    if previous != updated:
        backup = project / '.tiny-sounds/PrivacyInfo.v29.xcprivacy'
        if not backup.exists():
            backup.write_bytes(previous)
        with tempfile.NamedTemporaryFile(dir=manifest.parent, delete=False) as handle:
            handle.write(updated)
        Path(handle.name).replace(manifest)
    if old != new:
        name = {V342: 'SceneDelegate.v34.2.swift', V32: 'SceneDelegate.v32.swift', V31: 'SceneDelegate.v31.swift', V30: 'SceneDelegate.v30.swift', V28: 'SceneDelegate.v28.swift', V274: 'SceneDelegate.v27.4.swift', V273: 'SceneDelegate.v27.3.swift'}.get(sha256(old).hexdigest(), 'SceneDelegate.before-keyboard.swift')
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
            for name in ['TinySounds.py', 'ios/App/App/SceneDelegate.swift', 'ios/App/App/PrivacyInfo.xcprivacy']:
                archive.extract(name, temp)
            project = upgrade(folder, Path(temp))
    else:
        project = upgrade(folder, Path(__file__).resolve().parent)
    print('Tiny Sounds update installed. Select Tiny Sounds and press Command-R.')
    subprocess.run(['open', str(project/'App.xcodeproj')], check=True)


if __name__ == '__main__':
    main()
