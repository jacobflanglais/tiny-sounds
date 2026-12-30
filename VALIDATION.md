# Tiny Sounds validation · v32 follow-up

The incoming checklist combined a v27.4 simulator session and mirrored iPhone sessions on v30 and v31. Of 260 cases, 153 were marked passed, 8 failed, 44 blocked, 1 skipped and 54 untested. Those counts describe the combined report. No build has 153 confirmed passes based on that evidence.

The v31 follow-up demonstrated Google sign-in, a local Synced status after selecting a board, a WAV import and preview, and saving and removing a temporary sound. A second device still needs to confirm those changes. The v30 picker failure and the successful v31 WAV import cover different runs and formats.

The 54 unchecked cases span recordings (22), photos and imports (10), iPhone behavior (12), and offline use (10). The blocked and skipped cases also need follow-up.

## Retest on a physical iPhone

Use [the checklist](checklist/) with updated build, date and device details. Record direct touch, Mirroring and simulator checks separately. Earlier untagged results keep their unknown scope. Each case shows its latest rating.

1. Check the original drawing and a real photo at five, six and twelve tiles, in portrait and landscape. The drawing should keep every stroke on a continuous background. Photos should fill the tile. Check framing and the playback flash. If a saved image cannot be decoded, verify the fallback initial and warning before replacing anything.
2. Tap the gear, immediately hold it, then release early. Repeat through the gate. Check the progress card, the search keyboard and the initials field in light and dark appearances.
3. Preview Puppy then Kitty with layered sounds enabled. Listen for overlap. Check the two instrument icons, vehicle copies and the numbered pattern cue. Compare prompts with the system voice and a downloaded higher-quality English voice.
4. With Mirroring disconnected, test microphone permission, a main recording, spoken name and variation. Compare previews and saved audio after relaunch, with and without noise reduction. Try M4A, WAV and a short video on the device.
5. Back up first. Use disposable boards on two accounts to check family acceptance, switching, combined edits, different edits to the same sound, cancellation, stale choices, restore and revocation. Confirm the resulting content independently on the other device.
6. Complete the outstanding offline, interruption, audio quality, 15-minute performance and supervised toddler checks. Check Xcode runtime diagnostics during those runs. No warning in a sampled session establishes only that session's observation.
