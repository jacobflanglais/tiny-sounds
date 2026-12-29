# Tiny Sounds for iOS

The Capacitor project packages the local edition. It has no account, sync, invitations, browser updates or print actions. Move a board from the web via Modes → Export, then import the file in the app. Both editions share the player library model. Back up before replacing a board.

## Build and sign

1. On a Mac with Node 22+ and Xcode 26 or later, run `npm ci` and `npm run sync` in this directory. Run sync after web changes. Generated web assets are ignored. The checked-in artwork can be regenerated with `node artwork.mjs`. The synthetic Monkey effect can be regenerated with Node and FFmpeg using `node monkey.mjs`.
2. Open `ios/App/App.xcodeproj` and resolve Swift packages. Select the App target and your signing team. Confirm ownership of `com.jacobflanglais.tinysounds` or change the identifier in both the project and capacitor.config.json. Check version 27.1 and increment the build number for each upload.
3. Test an archive on real devices before distributing through TestFlight. Validate the archive and review the aggregated SDK privacy report and export compliance with your signing team.

## Review notes and acceptance checks

Launch directly into play. No login is required. Hold the gear for three seconds and solve the addition problem to access adult controls. Choose Sounds to record or edit and Modes for activities and backups. Microphone, camera and photo access are optional. First words can use a recorded label or an installed English voice.

- Check a small iPhone and iPad in both orientations, Airplane Mode, interrupted playback, headphones, mute switch, lock/resume and bedtime fade. Measure startup, idle energy and memory with Instruments.
- Test VoiceOver, Switch Control, larger text, reduced motion, contrast, gear hold, wrong answers, cancel and permission denial. Confirm that child play cannot access pictures, export or external links.
- Record a clip with a photo, restart, switch players and restore a backup. Test cancelling the share sheet, deleting data and reopening. Verify no unexpected network requests.
- Review sound licenses and required attribution in the bundled credits, including share-alike terms. The web Monkey excerpt is replaced in this edition. Confirm all redistribution rights before submission.
- Verify [privacy and support](https://jacobflanglais.github.io/tiny-sounds/privacy.html) and a monitored support contact. The expected privacy label is Data Not Collected, subject to the signed build audit. Complete the age rating, Kids Category review if applicable, parental gate review, content rights and export questions. Supply real screenshots, support details and store listing in App Store Connect.

## Suggested listing

**Tiny Sounds**
*Family voices and sound games*

Tap a picture to hear a familiar voice, animal or vehicle. Build a board together with your own photos and recordings. Switch between players, try a matching game or wind down with quieter play. Works offline without an account.
