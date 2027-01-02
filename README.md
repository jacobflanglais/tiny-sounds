# Tiny Sounds

[Try the discovery preview](https://jacobflanglais.github.io/tiny-sounds/preview/) · [Testing guide and roadmap](ROADMAP.md)

A private offline soundboard for little hands, built with vanilla HTML, CSS, and JavaScript. No build step. Optional private device sync uses sign-in.

## Play

Tap a tile to play its sound with gentle bounce and wave-ring feedback. The four starter tiles play a dog bark, cat meow, duck quack, and car horn. All defaults play for four seconds, with short calls repeated at their original pitch. Defaults and custom recordings fade out over their final half-second (or 1.2 s in calm mode), bounded to the final half of very short clips. Custom recordings retain their saved length. Audio passes through an adjustable volume ceiling and soft limiter. Tapping a playing tile again stops it cleanly, and a tiny wave indicator shows which tile is active.

### New in v19–v21

- **Play** adapts to 1–12 tiles in portrait and landscape. Shuffle selects a random set from the saved board. Undo is available until the next board change. Recently played counts the last 50 normal play taps on this device and can be cleared. Optional vibration and screen wake lock appear on supported devices.
- **Recordings** retain up to five choices in the open editor, including the original when editing. Saving keeps only the selected take. New takes get adjustable silence trimming and volume balancing. Microphone noise suppression and single-face framing depend on browser support. Reset restores the full clip at normal gain.
- **Import audio or video** reads a local file up to 25 MB, starting at the entered second. The browser must support decoding its audio track. Up to 15 seconds of mono WAV audio is kept. The original file and video frames stay off the server.
- **Modes → Learning activities** offers Find the sound, Copy the pattern, Name the animal, First words, Family voices and Musical playground. Family voices needs two saved photo recordings. First words uses a recorded label or the device speech engine. Hold the gear to end an activity without changing the saved board.

## Choose and create buttons

Hold the bottom-right gear for three seconds. Open **Sounds** to search **All** sounds or filter by **Built-in** or **My recordings**. The built-in collection contains 25 classic bundled sounds plus 10 bonus offline sounds (Vehicles, Music, Things, Nature, and Silly), all playable offline. Star any sound and tap the star beside search to see only favorites. Open the three-dot menu to edit or delete saved sounds. Preview one, then choose **Add to play**. At 12 selected buttons, choose one to swap out; both remain saved.

Recordings and saved bonus sounds share 25 spaces. Choose **Add a sound**, enter a name, pick a tile color and emoji or take/choose a photo (with drag-to-pan and zoom framing), then record and save up to 15 seconds of audio. Inside the editor you can also trim the start/end with a live waveform preview, adjust per-tile volume, record up to 2 extra clips for variety (tapping cycles through them), and record an optional spoken label. Personalizing a library sound’s color, emoji, trim, volume, extra clips, or spoken label updates it in place; changing its name, photo, or main audio creates a custom copy.

**Modes** includes quick-switch **Board presets** (Starters, Farm Animals, Wild & Backyard, Vehicles, Music, Bedtime & Calm, Family Faces, plus your own saved presets), the **Find the sound** mini-game, **Story / phrase builder**, **Lullaby / calm mode**, **Layer sounds (chord mode)**, **Tap again to stop**, **Full-screen pop** and **Playful bounce** toggles, **High-contrast theme**, **Global volume ceiling**, **Spoken labels** (before/after with optional device-voice fallback and “Say it with me” pause), **Bedtime session timer** (5–30 minutes across all taps, with a gradual fade over the last 30 seconds), one-tap **Export / import backup (.json)**, and **Print cards** for matching physical cut-out cards.

The collection holds 50 sounds: 25 defaults and 25 custom recordings (bonus sounds added to your board count as custom entries so private device sync stays compatible). The play screen shows at most 12. Icons, labels, and spacing scale to each tile. Unframed custom photos fit without cropping; zoomed/repositioned photos fill the tile cleanly. Long labels wrap to two lines, with one-line ellipsis in very short landscape tiles; accessible names remain complete. Drag active cards' dotted handles to reorder, or use the arrows.

Photos and recordings persist offline in IndexedDB. Sign in to privately sync the collection and play selections across devices. Offline changes upload when connected. Clearing browser storage can remove local copies.

## Install on a phone

Open the HTTPS site online. Hold the gear and wait for **Up to date** and the installed version. In Safari on iPhone, choose **Share → Add to Home Screen**. In Android Chrome, choose **Install app** or **Add to Home screen**. Launch from that icon and sign in to the same account to download your board, or add your family content there. After the initial setup, it works offline.

## Run locally

From this folder, run:

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Open http://localhost:8080. Microphone recording requires HTTPS or localhost. Opening an HTML file directly is not supported for installation.

## Deploy

GitHub Pages: publish the `main` branch from `/(root)`. All assets and installation paths are relative to support repository subpaths. Change both `VERSION` in `sw.js` and the `app-version` meta tag in `index.html` for every release. Add new runtime files to the precache list. A version mismatch rejects the installation to retain the previous working cache.

The app checks when opened, brought to the foreground or reconnected. An idle play screen can apply an update automatically. In Parent Mode, **Check for updates** becomes **Update now** when the download is ready. The worker waits for activation and only replaces app files. IndexedDB recordings, profiles, and backups stay in place.

Run `node --test` to check updates, audio tools and sync behavior.

## Sound credits

See [SOUND-CREDITS.md](SOUND-CREDITS.md) for the bundled recordings, modifications, creators, and audio licenses.

## Device sync

Hold the gear and open **Account & sync** in the header. Sign in with the same account on each device. Sounds, additional clips, spoken labels, favorites, presets and settings sync when connected. Independent changes can merge automatically. Review competing edits before choosing a board. Restore up to five recent local backups here, even while signed out. See [SYNC.md](SYNC.md) for access controls, data models, and recovery behavior.

## Releases v22–v34.3

- **v22** improves interrupted playback, startup, hidden-tab activity and recovery when a cloud board disappears.
- **v23** adds system, light and dark appearance options and revised navigation.
- **v24** supports up to eight players with separate tile selections and settings. Toddler mode limits play to six buttons. Editing or deleting a sound affects the shared library for all players.
- **v25** adds adaptive difficulty and per-player insights stored on this device. Results are play history, not a developmental assessment.
- **v26** adds Account → Family sharing to the web app. Share a snapshot of active names, emoji and main sounds or request one voice recording. Anyone with a link can use it. Links expire after seven days, with up to four active at once. Review and save contributions before expiration. Revoke links to close access. Changes after sharing require a new snapshot. Apply the family migration in supabase/migrations before enabling this on another backend.
- **v27** adds privacy controls, local erasure and a grown-up check. This version initially required the check on iOS.
- **v28** makes the question optional in Modes on both platforms. The three-second hold always applies. The [local iOS edition](native/APP-STORE.md) uses a native microphone for sounds, variations and recorded names. Add a sound also supports drawing an icon and choosing the exact tile to move off a full play board. Bedtime starts its own optional countdown and stays silent at zero until a parent exits.
- **v29** adds native iOS playback, speech, microphone metering and Save to Files. Modes groups backups with previous versions on iOS. Spoken names need a recording or an enabled device voice. Preview works without changing these settings. The editor offers line symbols, custom text, photos or drawings with independent ink and tile colors.
- **v30** adds optional email sign-in and family invitations on iPhone and iPad. Use the same account for personal devices. To invite another adult, choose Account → Guest links → Invite one recording. They can submit a voice clip in a web browser. Review it before saving to Sounds. Each invitation accepts a single contribution. The update also stores local iOS media as bytes, adds a live microphone waveform and provides variation editing. Noise reduction applies only to newly captured clips and softens pauses without separating overlapping voices.
- **v31** adds Google sign-in on iOS and permanent editors. Open Account → Family editors and invite the other adult’s sign-in email. They accept in the same menu and choose Open board. Repeat Open board on each device where they want to edit that board. Use Guest links for one-time contributions. See [sync details](SYNC.md).
- **v32** adds per-sound sync review, optional combination, and recovery of previous boards. Photos fill the Play tile, drawings keep their proportions and the gear hint clears when holding begins. Library previews are exclusive even when Play allows layering. The [checklist](checklist/) tags new results by build and device. See the [validation notes](VALIDATION.md).
- **v33** adds Voice Glow on playing tiles and Voice Ring around the active recording button. Both follow the board theme. Playback uses Web Audio or the iOS player meter and never opens the microphone. Calm, Bedtime, high contrast and reduced motion keep feedback still. Existing Xcode exports need the [native upgrade](native/APP-STORE.md) once for playback metering.
- **v34** unifies the native board and activities under the **Tiny Sounds** Xcode scheme. Tap Explore to play and Board to return. See the [iPhone checklist](https://jacobflanglais.github.io/tiny-sounds/checklist/?build=34).
- **v34.1** repairs saved bonus tiles that contain the exact bytes of a different bundled sound when both original labels match. [Run the iPhone retest](https://jacobflanglais.github.io/tiny-sounds/checklist/?build=34.1).
- **v34.2** keeps iPhone Explore focused on play. Hold its gear for three seconds for activity settings and Family, or use Modes → Activity settings & family on the original board. [Test the parental controls](https://jacobflanglais.github.io/tiny-sounds/checklist/?build=34.2).
- **v34.3** ([iPhone retest](https://jacobflanglais.github.io/tiny-sounds/checklist/?build=34.3)) adds six sound collections to Explore, grouped by Vehicles, Nature, Everyday, Music, Silly and Animals. All contribute to the same Garden for each explorer. Grownups can reset an individual garden. The iOS playback change requires a new native build.

### Release verification

Use a full Git checkout with Node 22+, Python 3.12, Playwright and Chromium. Run from the repository root.

```sh
node --test
npm --prefix native ci
npm --prefix native run sync
python tests/browser_smoke.py
git diff --check
```

The smoke test installs v21 from Git on localhost, checks for a new release, applies it, verifies saved preferences and offline audio data, then exercises the packaged parental challenge and credits. For native releases also check the marketing version, package version and build number. Run the physical device checklist separately.

Publish reviewed commits to main and verify the Pages deployment for that commit. Compare the production index version and worker version. On an installed copy check the version in Parent Mode, play a saved tile, then reopen offline. For rollback publish the previous assets under a fresh cache version.
