# Tiny Sounds for iOS

The iOS and iPadOS app works offline. Signing in with the same Google account or Tiny Sounds email and password as the website enables private sync. Use Account → Guest links to invite a single contribution for review. Keep Apple signing details out of version control. Back up before replacing a board.

## Build and sign

1. On a Mac with Python 3.9+, Node 22+ and Xcode 26 or later, run `npm ci` and `npm run sync` in this directory. Run sync after web changes. Generated web assets are ignored. The checked-in artwork can be regenerated with `node artwork.mjs`. The synthetic Monkey effect can be regenerated with Node and FFmpeg using `node monkey.mjs`.
2. Open `ios/App/App.xcodeproj` and resolve Swift packages. Select the App target and your signing team. Confirm ownership of `com.jacobflanglais.tinysounds` or change the identifier in both the project and capacitor.config.json. Check version 33.0 and increment the build number for each upload.
3. Test an archive on real devices before distributing through TestFlight. Validate the archive and review the aggregated SDK privacy report and export compliance with your signing team.

## Test the discovery activities on a signed iPhone

For an existing v33 Tiny Sounds Auto export, run `python3 -I native/TinySoundsPlay.py` from the repository or `python3 -I ~/Downloads/TinySoundsPlay.py` with the standalone installer. Choose the existing project folder containing `ios`. The installer checks the v33 updater and adds a shared **Tiny Sounds Play** scheme. Signing, the target and bundle ID stay the same. A fresh export needs the [Auto setup](#build-and-sign) first.

Choose **Tiny Sounds Play**, your iPhone and **Command-R**. The debug scheme refreshes the bundled activities from main on every build. Use **Board** for regular play, then **Grown-ups → Modes → Open Play preview** to return. Local takes disappear when leaving Play. The activities have separate explorer settings and shared messages. Normal board edits still affect your regular board.

Run **Tiny Sounds Auto** online to restore the regular package. Both schemes write the generated App/public folder. If refresh fails, the last successful package remains. Check the sync log in `.tiny-sounds/last-sync.txt`. Run `npm run sync` in native before archiving to exclude all test content.

## Review notes and acceptance checks

Launch directly into play. No login is required. Hold the gear for three seconds and solve the optional addition problem (enabled by default) to access adult controls. Choose Sounds to record or edit and Modes for activities and backups. Microphone, camera and photo access are optional. First words can use a recorded label or an installed English voice.

- Check a small iPhone and iPad in both orientations, Airplane Mode, interrupted playback, headphones, mute switch, lock/resume and bedtime fade. Measure startup, idle energy and memory with Instruments.
- Test VoiceOver, Switch Control, larger text, reduced motion, contrast, gear hold, wrong answers, cancel and permission denial. Confirm that child play cannot access pictures, export or external links.
- Record a clip with a photo, restart, switch players and restore a backup. Test cancelling the share sheet, deleting data and reopening. Verify no unexpected network requests.
- Review sound licenses and required attribution in the bundled credits, including share-alike terms. The web Monkey excerpt is replaced in this edition. Confirm all redistribution rights before submission.
- Verify [privacy and support](https://jacobflanglais.github.io/tiny-sounds/privacy.html) and a monitored support contact. Declare the account-linked email, user ID, audio, photos and user content used for app functionality. Verify in-app account deletion support before App Store distribution. Complete the age rating, Kids Category review if applicable, parental gate review, content rights and export questions. Supply real screenshots, support details and store listing in App Store Connect.

## Suggested listing

**Tiny Sounds**
*Family voices and sound games*

Tap a picture to hear a familiar voice, animal or vehicle. Build a board together with your own photos and recordings. Switch between players, try a matching game or wind down with quieter play. Works offline without an account.

## Keep a personal Xcode copy up to date

Quit Xcode. Run `python3 -I native/TinySounds.py` from the repo or `python3 -I ~/Downloads/TinySounds.py` from the standalone download. Select the existing Tiny Sounds folder containing ios. Pick **Tiny Sounds Auto** in Xcode and run on the phone. This setup uses Xcode's Python and Git. No npm setup is needed for a previously exported project.

Each Debug build with that scheme fetches public main. The Mac packages the web assets locally and replaces App/public only when they change. The first previous folder is kept in ios/App/.tiny-sounds/original. Avoid making edits inside public. The scheme leaves the team, bundle ID, Xcode version fields, Swift files and plugins alone. The in-app version identifies the bundled assets. A native wrapper or packaging change requires updating the Mac setup separately.

Check ios/App/.tiny-sounds/last-sync.txt for the last successful revision. Network failures retain the installed assets. Select the original App scheme to stop checking. For release archives use a reviewed checkout, run npm ci and npm run sync, and verify the Xcode version and build number separately. The scheme runs only for Debug builds. Nothing is downloaded by the installed app.

### v33 native playback metering upgrade

Existing v27–32 exports need the updated Swift player for Voice Glow. Quit Xcode and run `python3 -I native/keyboard_upgrade.py` from this repository or launch the packaged installer with `python3 -I ~/Downloads/TinySounds33.pyz`. Choose the original project folder. It backs up the original SceneDelegate and leaves signed project settings alone. Modified Swift files are protected. Future asset syncs use the same scheme.

On an iPhone with the hardware keyboard disconnected, hold the gear. Verify the branded For grown-ups card shows a number pad automatically. Check landscape, larger text, dark mode and high contrast. Closing with the × button must leave the board locked. A wrong answer must offer a new question. A correct answer must open the parent controls. Web and pre-v27.3 shells retain the HTML prompt. The v27.3 shell uses an Apple alert until upgraded.

Test the microphone on a physical iPhone. Allow access, record a main sound, a variation and a spoken name. Preview all three, save and relaunch. Verify the two sounds alternate and the name plays when enabled in Modes. Deny permission and verify that the editor offers Settings guidance. Cancel an import and make sure the draft survives. Turning off the grown-up question keeps the three-second hold. Review access to backups, external credits and erasure before Kids Category submission.

For v29, test Modes → Backups → Save to Files. Cancel once and verify the status, then save a copy and confirm it appears in Files. Test importing only on a disposable board. Verify label preview before recording a name, recorded names before and after a sound, microphone level feedback, playback after shuffle, and audio recovery after a phone call.
