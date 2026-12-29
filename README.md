# Tiny Sounds

A private offline soundboard for little hands, built with vanilla HTML, CSS, and JavaScript. No build step. Optional private device sync uses sign-in.

## Play

Tap a tile to play its sound with gentle bounce and wave-ring feedback. The four starter tiles play a dog bark, cat meow, duck quack, and car horn. All defaults play for four seconds, with short calls repeated at their original pitch. Defaults and custom recordings fade out over their final half-second (or 1.2 s in calm mode), bounded to the final half of very short clips. Custom recordings retain their saved length. Audio passes through an adjustable volume ceiling and soft limiter. Tapping a playing tile again stops it cleanly, and a tiny wave indicator shows which tile is active.

## Choose and create buttons

Hold the bottom-right gear for three seconds. Open **Sounds** to search **All** sounds or filter by **Built-in** or **My recordings**. The built-in collection contains 25 classic bundled sounds plus 10 bonus offline sounds (Vehicles, Music, Things, Nature, and Silly), all playable offline. Star any sound and tap the star beside search to see only favorites. Open the three-dot menu to edit or delete saved sounds. Preview one, then choose **Add to play**. At 12 selected buttons, choose one to swap out; both remain saved.

Recordings and saved bonus sounds share 25 spaces. Choose **Add a sound**, enter a name, pick a tile color and emoji or take/choose a photo (with drag-to-pan and zoom framing), then record and save up to 15 seconds of audio. Inside the editor you can also trim the start/end with a live waveform preview, adjust per-tile volume, record up to 2 extra clips for variety (tapping cycles through them), and record an optional spoken label. Personalizing a library sound’s color, emoji, trim, volume, extra clips, or spoken label updates it in place; changing its name, photo, or main audio creates a custom copy.

**Modes** includes quick-switch **Board presets** (Starters, Farm Animals, Wild & Backyard, Vehicles, Music, Bedtime & Calm, Family Faces, plus your own saved presets), the **Find the sound** mini-game, **Story / phrase builder**, **Lullaby / calm mode**, **Layer sounds (chord mode)**, **Tap again to stop**, **Full-screen pop** and **Playful bounce** toggles, **High-contrast theme**, **Global volume ceiling**, **Spoken labels** (before/after with optional device-voice fallback and “Say it with me” pause), **Bedtime session timer** (5–30 minutes across all taps, with a gradual fade over the last 30 seconds), one-tap **Export / import backup (.json)**, and **Print cards** for matching physical cut-out cards.

The collection holds 50 sounds: 25 defaults and 25 custom recordings (bonus sounds added to your board count as custom entries so private device sync stays compatible). The play screen shows at most 12. Icons, labels, and spacing scale to each tile. Unframed custom photos fit without cropping; zoomed/repositioned photos fill the tile cleanly. Long labels wrap to two lines, with one-line ellipsis in very short landscape tiles; accessible names remain complete. Drag active cards' dotted handles to reorder, or use the arrows.

Photos and recordings persist offline in IndexedDB. Sign in to privately sync the collection and play selections across devices. Offline changes upload when connected. Clearing browser storage can remove local copies.

## Install on a phone

Open the HTTPS site online. Hold the gear and wait for **Ready for offline play**. In Safari on iPhone, choose **Share → Add to Home Screen**. In Android Chrome, choose **Install app** or **Add to Home screen**. Launch from that icon and sign in to the same account to download your board, or add your family content there. After the initial setup, it works offline.

## Run locally

From this folder, run:

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Open http://localhost:8080. Microphone recording requires HTTPS or localhost. Opening an HTML file directly is not supported for installation.

## Deploy

GitHub Pages: publish the `main` branch from `/(root)`. All assets and installation paths are relative to support repository subpaths. Increment the cache version in `sw.js` when changing cached files, then reopen online to update.

## Sound credits

See [SOUND-CREDITS.md](SOUND-CREDITS.md) for the bundled recordings, modifications, creators, and audio licenses.

## Device sync

Hold the gear and open **Account & sync** in the header. Sign in with the same account on each device. Sounds, additional clips, spoken labels, favorites, presets and settings sync when connected. Independent changes can merge automatically. Review competing edits before choosing a board. Restore up to five recent local backups here, even while signed out. See [SYNC.md](SYNC.md) for access controls, data models, and recovery behavior.
