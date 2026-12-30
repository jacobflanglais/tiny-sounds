# Private device sync

Tiny Sounds uses Supabase Auth, the `tiny_sound_boards` table, the private `tiny-sounds-media` bucket and helper functions in `tiny_sounds_private`.

## Backend isolation

The hosted project uses `public.tiny_sound_boards` as its only public application table. Board ownership references Supabase Auth directly. Signup does not create a separate profile or copy an email address into an application table.

The one-time hosted migration `retire_legacy_app_backend` removed the previous application's 15 public tables, signup trigger and two helper functions. It verified row counts before removal. Data-only snapshots remain in `retired_app_archive` with row-level security and no grants to anonymous, authenticated or service roles. Never expose this schema through the Data API. The archive contains no live triggers or foreign keys and is independent of Tiny Sounds backups. This retirement operation is specific to the hosted project and should not be replayed on fresh installations.

## Parent flow

Hold the gear for three seconds and open **Account & sync**. Use the same account on each device. Photos, recordings, extra clips, spoken labels, tile customization, favorites, preferences, user presets, ordering and active selection sync together. Session timers stay local. Anonymous local play remains available.

The local IndexedDB board remains the source for playback. Changes save locally first, then upload in the background. Offline edits queue until the connection returns. The app checks for remote changes on sign-in, reconnect, return to the app, entry to parent controls, and about every 30 seconds while signed in. A new starter-only device adopts the account board automatically. A device with personal content asks before replacing anything.

When both boards change, the app compares them with the last confirmed account revision. Independent item changes can merge. A missing common revision, competing edits, incompatible reordering or exceeding a limit requires a choice. Open **Compare changes**, then **Combine sounds**. Pick a layout and settings source. Check the unique sounds to keep and select a version of each conflicting sound. Unique items absent from the chosen layout are saved off Play. IDs determine identity, so two separate recordings with the same name can both survive. If one device deleted a sound, uncheck it to keep the deletion. Exceeding the capacity blocks the combination until it fits.

**Keep one whole board** is available for replacing a version. **Decide later** leaves playback available. Sync rechecks both revisions before accepting a decision. Combined boards have two labeled local checkpoints, one for each original. Choosing a whole board saves the displaced version. The immediate restore controls apply to the current session. After reopening the app, use the local backup history. Restores save the current state and then sync the restored board, subject to the same revision checks.

The app keeps the five latest local checkpoints in IndexedDB, plus any legacy sounds-only backup. Checkpoints include the sounds and their settings, presets and extra files. Restoring creates a checkpoint first and queues the restored board for sync. Export important recordings separately. Browser storage can be cleared and a damaged file may also be unreadable in local history.

Signing out ends this device’s session. Local sounds and backups remain on this device.

## API and data model

The public frontend contains only a Supabase URL and publishable key. No secret or service-role key is bundled. The pinned Supabase JS SDK 2.119.0 is stored in `vendor/`, including its MIT license, and cached for offline use.

Authentication uses Supabase Auth with PKCE for Google redirects, email/password sign-in, account verification, password recovery, and session refresh. Tiny Sounds uses the dedicated browser storage namespace `tiny-sounds-auth-v1`.

`public.tiny_sound_boards`:

- `user_id uuid`: authenticated owner, primary key.
- `revision bigint`: monotonically increasing cloud revision.
- `items jsonb`: ordered array of at most 50 sound manifests (25 library and 25 custom, with at most 12 active), at most 128 KiB total.
- `updated_at timestamptz`: last cloud write.

The first item also carries `settings` with preferences and presets. Optional `extras` per item include framing, customization, a spoken label and up to two extra clip references. The clip validation trigger rejects missing media and older clients trying to discard settings. Each manifest item has `id`, `name`, `emoji`, `color`, `demo`, `kind`, `catalogKey`, `active`, optional `demoKey` and `demoVersion`, `audio`, and nullable `photo`. Custom media entries have `path` and MIME `type`. Library audio uses `{builtin: catalogKey, version, type: "audio/mpeg"}` with a validated catalog key and no photo. Library references reconstruct the bundled recording locally and consume no private media quota. Legacy manifests remain supported and normalize into the collection model. Objects are immutable, addressed as `<owner UUID>/<SHA-256>.bin`. The path hash is verified after downloads. Actual blobs live in the private Storage bucket and IndexedDB; manifests contain no encoded photos or audio.

The client reads its manifest through the Supabase Data API. `tiny_sounds_save_board(p_expected_revision bigint,p_items jsonb)` performs an owner-scoped compare-and-set. A stale revision returns HTTP 409 (`PT409`). The RPC verifies each referenced file exists and belongs to the caller, validates known library references, and enforces collection and active-selection limits. It runs as `SECURITY INVOKER` with an empty search path.

Local IndexedDB `state` keys:

- `board`: ordered items with Blob fields.
- `revision`: local write counter for cross-window conflict protection.
- `sync-meta`: `{owner,remoteRevision,dirty,lastSync,base}` with the last confirmed manifest.
- `backup-index`: ordered checkpoint keys and dates. Legacy `board-backup` is still readable.
- `prefs`, `item-extras`, `custom-presets`: committed with board revisions.

Media uploads are limited to 5 MiB each, 25 MiB per account, and 100 MiB for Tiny Sounds in total. The quota helper uses a transaction lock to serialize bucket accounting. Private helpers have restricted grants and fixed search paths. A storage-limit error preserves all local content and reports that sync needs attention; no automatic billing upgrade occurs.

RLS limits table rows and Storage paths to `auth.uid()`. Anonymous callers have no board-table privileges. Interrupted uploads are reclaimed before new uploads, and failed pushes clean up their staged objects. Cleanup deletes only unreferenced files, with server-side checks preventing removal of files referenced by the latest manifest. The RPC and cleanup checks share a transaction lock so deleted files cannot become live references during cleanup.

## Deployment

Apply the extra media migration in `supabase/migrations` before deploying to a new backend with the base schema. Runtime files include `board-sync.js`, `catalog.js`, `demo-sounds.js`, `sync-config.js`, `sync.js`, and `vendor/`. Their paths are in the service worker precache. Auth redirects must allow `https://jacobflanglais.github.io/tiny-sounds/` (and the exact localhost origin used during development). Add these redirects to the existing Auth configuration.

## Verification

Live backend tests use disposable accounts, two isolated browser contexts for one account, and another context for a different account. Coverage includes photo/audio transfer, offline reload and playback, queued edits, conflict selection and backup restore, stale revision rejection, unauthorized board/media reads, and protection of referenced files from deletion. Test credentials remain in ignored local work files and are removed after testing.

## Family editors and Google login in v31

Apply the editors migration after the extra-media migration. Run `supabase/tests/editors.sql` to check membership and storage access with temporary accounts in a rolled-back transaction. Only verified email owners can accept a pending invitation. Expiry applies to pending invitations. Editors may leave or the owner may remove them. Both actions revoke future server access. The owner manages other editors. Membership does not grant access to other boards.

Each device retains one active board. Open **Account → Family editors** to switch. A switch backs up the current board locally before loading a different board. Edits sync to the selected owner’s board, including player settings. Only the owner cleans up unreferenced uploads. Revocation cannot erase downloaded data or exported backups.

The iOS app uses ASWebAuthenticationSession and the existing production HTTPS redirect. Publish the website including ios-return.js before testing. The app holds the PKCE verifier, the system browser forwards a short-lived authorization code to the requesting app, and Supabase exchanges it for a session. Changing the production origin requires updating the native login URL, redirect script, native web root and Supabase allowlist together.
