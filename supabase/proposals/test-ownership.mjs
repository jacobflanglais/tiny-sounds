// Run against an isolated in-memory PostgreSQL instance. No live board data.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const db = new PGlite();
const [parent, taylor, guest] = [1, 2, 3].map((id) => '00000000-0000-4000-8000-00000000000' + id);
await db.exec(`
create role anon;
create role authenticated;
create schema tiny_sounds_private;
create schema auth;
create table auth.users(id uuid primary key);
insert into auth.users values ('${parent}'), ('${taylor}'), ('${guest}');
create function auth.uid() returns uuid language sql as $$select current_setting('test.actor')::uuid$$;
create table public.tiny_sound_boards(user_id uuid primary key, items jsonb);
create table tiny_sounds_private.editors(owner_id uuid, editor_id uuid);
insert into tiny_sounds_private.editors values ('${parent}','${taylor}'), ('${parent}','${guest}');
insert into public.tiny_sound_boards values ('${parent}', '[{"id":"a","settings":{"voice":"willow"}},{"id":"b"}]');
`);
await db.exec(readFileSync(new URL('./contributor-ownership.sql', import.meta.url), 'utf8'));
const a = { id: 'a', settings: { voice: 'willow' } },
  b = { id: 'b' },
  c = { id: 'c', kind: 'custom' },
  d = { id: 'd', kind: 'custom' };
const become = (actor) => db.query("select set_config('test.actor',$1,false)", [actor]);
const update = (items) => db.query('update tiny_sound_boards set items=$1::jsonb', [JSON.stringify(items)]);
const mine = async () =>
  (await db.query('select public.tiny_my_contributions($1) id', [parent])).rows.map((r) => r.id);
await become(taylor);
await update([a, b, c]);
assert.deepEqual(await mine(), ['c']);
await become(guest);
assert.deepEqual(await mine(), []);
await update([a, b, c, d]);
for (const items of [
  [a, b, d],
  [a, b, { ...c, name: 'change' }, d],
  [a, c, d],
  [a, { ...b, author: guest }, c, d],
  [a, c, b, d],
  [a, b, c, d, d],
  [{ ...a, settings: {} }, b, c, d],
  [a, b, c, d, { id: 'e', kind: 'library' }],
]) {
  await assert.rejects(update(items), (e) => ['42501', '22023'].includes(e.code));
}
await update([a, b, c]);
await become(taylor);
await update([a, b]);
await become(parent);
await update([a, b, c]);
await become(taylor);
await assert.rejects(update([a, b]), { code: '42501' });
await update([a, b, c, d]);
await db.exec('delete from tiny_sounds_private.editors');
assert.deepEqual(await mine(), []);
await assert.rejects(update([a, b, c]), { code: '42501' });
await db.close();
console.log('Owner, two contributors, protected edits, ID reuse and revocation passed');
