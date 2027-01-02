import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const db = new PGlite();
const [a, b, c] = [1, 2, 3].map((n) => '00000000-0000-4000-8000-00000000000' + n);
await db.exec(`create role anon;create role authenticated;create schema auth;create schema tiny_sounds_private;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
insert into auth.users values('${a}','one@example.org',now()),('${b}','two@example.org',now()),('${c}','other@example.org',now());
create function auth.uid() returns uuid language sql as $$select current_setting('test.actor')::uuid$$;`);
await db.exec(readFileSync(new URL('../migrations/20270101040000_family_circle.sql',import.meta.url), 'utf8'));
await db.exec('set role authenticated');
async function call(actor, action = 'list', family = null, id = null, addr = null) {
  await db.query("select set_config('test.actor',$1,false)", [actor]);
  return (
    await db.query("select public.tiny_family_circle($1,$2,$3,$4,'Hello',$5) as data", [
      action,
      family,
      id,
      addr,
      action === 'share' ? 'A'.repeat(16000) : null,
    ])
  ).rows[0].data;
}
let state = await call(a, 'invite', null, null, ' TWO@example.org ');
const id = state.links[0].id;
assert.equal(state.members.length, 1);
await assert.rejects(call(a, 'invite', null, null, 'two@example.org'));
await assert.rejects(call(b, 'list', a));
await assert.rejects(call(c, 'accept', null, id));
state = await call(b, 'accept', null, id);
assert.equal(state.members.length, 2);
assert.equal(state.home, a);
state = await call(b, 'share', a);
const msg = state.messages[0].id;
assert.equal((await call(a, 'listen', a, msg)).replaceAll('\n', '').length, 16000);
await assert.rejects(call(c, 'listen', a, msg));
await assert.rejects(call(a, 'delete', a, msg));
assert.equal((await call(a, 'remove', a, id)).messages.length, 0);
await assert.rejects(call(b, 'share', a));
assert.equal((await call(b)).retired.length, 1);
assert.equal((await call(b, 'delete', null, msg)).retired.length, 0);
await db.close();
console.log('Family acceptance, deduplication, private audio, author-only removal and revocation passed');
