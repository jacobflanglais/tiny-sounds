# Tiny Sounds for iOS

The iOS and iPadOS app works offline. Signing in with the same Google account or Tiny Sounds email and password as the website enables private sync. Use Account → Guest links to invite a single contribution for review. Keep Apple signing details out of version control. Back up before replacing a board.

## Build and sign

1. On a Mac with Python 3.9+, Node 22+ and Xcode 26 or later, run `npm ci` and `npm run sync` in this directory. Run sync after web changes. Generated web assets are ignored. The checked-in artwork can be regenerated with `node artwork.mjs`. The synthetic Monkey effect can be regenerated with Node and FFmpeg using `node monkey.mjs`.
2. Open `ios/App/App.xcodeproj` and resolve Swift packages. Select the App target and your signing team. Confirm ownership of `com.jacobflanglais.tinysounds` or change the identifier in both the project and capacitor.config.json. Check version 33.0 and increment the build number for each upload.
3. Test an archive on real devices before distributing through TestFlight. Validate the archive and review the aggregated SDK privacy report and export compliance with your signing team.

## Unified iPhone test build

Select **Tiny Sounds** and run on your iPhone. Your existing board opens first. **Explore** opens Activities, Farm and Garden. Hold its gear for three seconds to open activity settings and Family. In Who’s That? the gear goes straight to Family. You can also enter from Modes → Activity settings & family on the original board. Returning to play or backgrounding Activities ends this access. Echo recording has its own three-second hold. These holds use the board’s optional math check. **Play** returns to your regular tiles. **Free Play** browses the collections without changing those tiles. Unshared activity takes last for that session. Shared messages and board edits have separate permissions. The activity volume respects the player's ceiling.

For v34.3, update older exports with the current native upgrade once. The updated Swift playback bridge and packaging script are both required. It backs up the recognized Auto and Play schemes under `ios/App/.tiny-sounds/previous-schemes` and installs one shared scheme. The generated public folder contains both experiences. The [v34 checklist](https://jacobflanglais.github.io/tiny-sounds/checklist/?build=34) keeps physical test results separate from previous builds. Check narration licensing and disable testing-only features before distribution.

For the v34.3 retest, compare Play, Little Farm, Meet them, Free Play, games, narration and post-recording previews with the Silent switch both on and off. Begin with low media volume and check that app mute, media zero and the parental ceiling still apply. Repeat after relaunch. Muted tests and simulated audio sessions cannot establish speaker output.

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

Quit Xcode. Run `python3 -I native/TinySounds.py` from the repo or `python3 -I ~/Downloads/TinySounds.py` from the standalone download. Select the existing Tiny Sounds folder containing ios. Pick **Tiny Sounds** in Xcode and run on the phone. This setup uses Xcode's Python and Git. No npm setup is needed for a previously exported project.

Each Debug build with that scheme fetches public main. The Mac packages the web assets locally and replaces App/public only when they change. The first previous folder is kept in ios/App/.tiny-sounds/original. Avoid making edits inside public. The scheme leaves the team, bundle ID, Xcode version fields, Swift files and plugins alone. The in-app version identifies the bundled assets. A native wrapper or packaging change requires updating the Mac setup separately.

Check ios/App/.tiny-sounds/last-sync.txt for the last successful revision. Network failures retain the installed assets. A fresh source checkout without the installed updater uses the assets from npm run sync. For release archives use a reviewed checkout, run npm ci and npm run sync, and verify the Xcode version and build number separately. The scheme runs only for Debug builds. Nothing is downloaded by the installed app.

### Native playback metering upgrade

Existing v27–32 exports need the updated Swift player for Voice Glow. Quit Xcode and run `python3 -I native/keyboard_upgrade.py` from this repository. Choose the original project folder. It backs up the original SceneDelegate and leaves signed project settings alone. Modified Swift files are protected. Future asset syncs use the same scheme.

On an iPhone with the hardware keyboard disconnected, hold the gear. Verify the branded For grown-ups card shows a number pad automatically. Check landscape, larger text, dark mode and high contrast. Closing with the × button must leave the board locked. A wrong answer must offer a new question. A correct answer must open the parent controls. Web and pre-v27.3 shells retain the HTML prompt. The v27.3 shell uses an Apple alert until upgraded.

Test the microphone on a physical iPhone. Allow access, record a main sound, a variation and a spoken name. Preview all three, save and relaunch. Verify the two sounds alternate and the name plays when enabled in Modes. Deny permission and verify that the editor offers Settings guidance. Cancel an import and make sure the draft survives. Turning off the grown-up question keeps the three-second hold. Review access to backups, external credits and erasure before Kids Category submission.

For v29, test Modes → Backups → Save to Files. Cancel once and verify the status, then save a copy and confirm it appears in Files. Test importing only on a disposable board. Verify label preview before recording a name, recorded names before and after a sound, microphone level feedback, playback after shuffle, and audio recovery after a phone call.
