# Tiny Sounds · discovery roadmap

[Open the interactive preview](https://jacobflanglais.github.io/tiny-sounds/preview/) in Safari or Chrome. This is a separate experiment for a grown-up to try with a child. Family now supports verified Tiny Sounds accounts. The preview has its own invitation list and private audio collection. It does not grant any rights to a v33 board. Existing v33 editor grants are separate and unchanged.

## Family invitations

Open Family → Invite or manage family. Sign in or create and verify an account. For Google, use the main app in the same browser first. Choose Invite an adult, enter their sign-in email and copy the Family link. No email invitation is sent. The recipient opens Family with that verified account and accepts within seven days. A pending invitation never creates a member. Use Refresh to pick up changes. To rejoin an accepted family after signing in, choose Open family.

Recording alone saves nothing to the server. Guest takes stay in the tab and never add a member. Reloading clears local takes. Selecting Share on your own message and confirming uploads it to the selected family. All current and future members can hear shared messages. Members see one another’s email names. Only authors can delete their own shared messages. Leaving or revocation hides their messages, which can be deleted or become visible again on rejoining. Use Lock controls on a shared device.

## What to test first

1. Let the child explore the farm without coaching. Observe which objects they try, whether they notice that an animal responded and whether they return to a favorite. Six discoveries are optional.
2. A grown-up can open the microphone icon to compare Willow and Theo on the same line. Try a word, a playful prompt and a bedtime phrase. Test the preferred narrator against a family take. Check intelligibility, tone and volume on the phone speaker. The generated voices are style experiments from Sound. Before commercial distribution, choose the production voice and confirm its licensing and disclosure requirements.
3. Try Activities → Find a Friend with sound and name prompts. Try Copy the Pattern twice. Check whether the child understands whose turn it is. Look for a helpful hint after two misses.
4. Choose Play → Free play to compare illustrated and emoji tiles. Rotate the phone, try larger text and check that stopping a sound stays easy.
5. Explore the optional activities separately. In Family, record a message and a guest take before trying Who’s That? Use a test phrase and avoid identifying details. Try Echo Echo. In Story Adventures, compare the pond and barn routes, then choose different endings. Check that an adult can decline microphone use without losing free play.
6. In Settings choose Save my feedback. Share the downloaded notes with the test device, the activity that felt easiest and the first confusing moment. The preview never submits this file.

## Flexible release order

Resolve privacy, data loss, crashes, microphone failures and playback regressions before features. Move the displaced feature to the next milestone and reconsider everything after it. Keep new activities optional. No streaks, timers that pressure the child, or lost progress for missing days.

| Milestone | Proposed scope | Evidence to advance |
| --- | --- | --- |
| v34 | Voice and reliability | Test one bundled narrator with family overrides, unified spoken guidance, quiet-take detection, normalization, audio interruption and headphone recovery. Confirm on a real phone after capture and while offline. |
| v35 | Navigation and illustrations | Test five adult destinations, bottom tabs on phones and a persistent sidebar on wide displays. Group Board and Sounds in Play. Retain the production parental gate. Keep translucent surfaces away from child targets. |
| v36 | Learning | Consolidate Find and Name, demonstrate pattern turns, add imitation to First Words and make encouragement optional. Start with the existing adaptive difficulty. Compare voluntary retries with and without the Garden. |
| v37 | Sound Safari | Ship one farm only if testing shows unprompted discovery and repeat interest. Treat the farm as the first new game candidate, ahead of extra worlds or a large rewards system. |
| v38 | Family | Require server-enforced authorship, revocation and recovery before expanding access. Then test collections, requests, family narration, Echo and Who’s That? |
| v39 | Quiet play | Test Goodnight Friends with personalized endings, soft fades and no reward prompts. Evaluate longer branching stories and the music mixer separately. |
| v40 | Release readiness | Accessibility, offline capacity, cross-device sync, safe volume, privacy review, parental controls and external beta readiness. |

Keep core play, family access, accessibility and reliability fixes free. Consider optional new worlds, story collections or instrument packs only after observing demand. Keep purchases behind the adult gate.

## Voice production

Start with one provider. Render reusable labels and prompts in batches before shipping, normalize and trim them together and bundle them with the app. Playback then incurs no API calls. Keep API credentials out of web and native packages. Evaluate OpenAI and ElevenLabs using the same approved script and playback levels. A family recording takes precedence, then a bundled voice, then an optional device fallback. Never send child audio to a narrator service. Confirm pricing and license terms before purchasing or shipping.

## Family release gate

The [ownership proposal](supabase/proposals/contributor-ownership.sql) is deliberately outside automatic migrations. Current shared clients still submit a complete board. Do not deploy this trigger on its own.

- Resolve pre-existing recordings with the owner. The historical board lacks authoritative creator IDs. Treat unassigned sounds as owner-managed until verified.
- Load the current member’s editable IDs on every board switch and reconnect. Make protected entries read-only, including reorder, replace, conflict resolution and bulk restore. Permit new contributions without displacing another tile or changing shared settings.
- Verify owner moderation, membership removal and a stale device reconnecting in separate authenticated sessions. Confirm storage policies protect the actual referenced media and clean unused assets safely. Keep per-child activity private.
- Run the isolated SQL checks by copying both proposal files into a temporary directory, installing the development dependency @electric-sql/pglite@0.6.4 there and running node test-ownership.mjs. The fixture exercises PostgreSQL triggers independently of live auth and storage.

## Test coverage

The release workflow builds the existing native app and exercises playback with a changing test signal and simulated ring input on iPhone and iPad. The preview workflow exercises the separate web prototype in WebKit and Chromium. Only Chromium injects a test microphone. Hardware mic quality, interruptions, Bluetooth, real family sessions and real-device behavior require separate validation.
