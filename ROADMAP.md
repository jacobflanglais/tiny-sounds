# Tiny Sounds · discovery roadmap

[Open the interactive preview](https://jacobflanglais.github.io/tiny-sounds/preview/) in Safari or Chrome. This is a separate experiment for a grown-up to try with a child. Family now supports verified Tiny Sounds accounts. The preview has its own invitation list and private audio collection. It does not grant any rights to a v33 board. Existing v33 editor grants are separate and unchanged.

## iPhone checks

Use the [v34 native checklist](https://jacobflanglais.github.io/tiny-sounds/checklist/?build=34) for the unified build. The browser session below has separate results.

Open the [16-check iPhone checklist](https://jacobflanglais.github.io/tiny-sounds/checklist/?preview=play) in Safari. This session has its own results and backup format. Record the device and iOS version. Keep the preview open while testing local guest voices and switch back to the checklist to mark results.

The preview workflow builds a disposable simulator app with the preview in its web view. It checks layout, route selection, speaker options, recording API availability and audio rendering. Physical microphone input, output routing and intelligibility require a real device. The v34 simulator build navigates from the board to the bundled activities.

## Family invitations

Open Family → Invite or manage family. Sign in and choose Invite an adult. Enter the email they will use for Tiny Sounds. Choose Email invitation and send the draft in your mail app, or copy and share the link. They have seven days to open it, sign in or create an account, verify their email and choose Accept invitation. Guests can record without joining. A pending invitation never creates a member. Use Refresh to pick up changes. To rejoin an accepted family after signing in, choose Open family.

For signup and Google redirects, allow `https://jacobflanglais.github.io/tiny-sounds/preview/?join=1` in Supabase Auth. Open verification links in the browser that started signup. If verification opens the main app or another browser, reopen the invitation and sign in with the verified address.

Recording alone saves nothing to the server. Guest takes stay in the tab and never add a member. Reloading clears local takes. Selecting Share on your own message and confirming uploads it to the selected family. All current and future members can hear shared messages. Members see one another’s email names. Only authors can delete their own shared messages. Leaving or revocation hides their messages, which can be deleted or become visible again on rejoining. Use Lock controls on a shared device.

## What to test first

1. Let the child explore the farm without coaching. Observe which objects they try, whether they notice that an animal responded and whether they return to a favorite. Six discoveries are optional.
2. A grown-up can open the microphone icon to compare Willow and Theo on the same line. Try a word, a playful prompt and a bedtime phrase. Test the preferred narrator against a family take. Check intelligibility, tone and volume on the phone speaker. The generated voices are style experiments from Sound. Before commercial distribution, choose the production voice and confirm its licensing and disclosure requirements.
3. Try Activities → Find a Friend with sound and name prompts. Try Copy the Pattern twice. Check whether the child understands whose turn it is. Look for a helpful hint after two misses. Use Choose animals to set the pool. The level guide in Settings explains how many choices appear and how patterns grow.
4. Choose Play → Free play to compare illustrated and emoji tiles. Rotate the phone, try larger text and check that stopping a sound stays easy. Use Choose sounds on the farm and in Free play to save separate selections for each explorer.
5. Explore the optional activities separately. In Who’s That?, try two named guest recordings without recording yourself. Then add your own voice or open a shared family with messages from multiple people. Use a test phrase and avoid identifying details. Try Echo Echo. In Story Adventures, compare the pond and barn routes, then choose different endings. Hear your whole adventure should read your chosen route continuously on a single page. Check that an adult can decline microphone use without losing free play.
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
- Run `npm --prefix supabase/proposals ci` and `npm --prefix supabase/proposals test` to verify ownership and the preview family RPC against isolated PostgreSQL fixtures.

## Test coverage

The release workflow builds the existing native app and exercises playback with a changing test signal and simulated ring input on iPhone and iPad. The preview workflow exercises the separate web prototype in WebKit and Chromium. Only Chromium injects a test microphone. Hardware mic quality, interruptions, Bluetooth, real family sessions and real-device behavior require separate validation.
