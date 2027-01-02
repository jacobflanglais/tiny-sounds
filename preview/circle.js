'use strict';
// Family management is a separate adult action. Never expose a board editor invitation here.
let api,
  actor,
  group,
  sessionVersion = 0,
  pending = false,
  guestChallenge;
function lockFamily() {
  sessionVersion++;
  actor = null;
  group = null;
  pending = false;
  clips = clips.filter((c) => !c.remote);
}
function familyPage() {
  const local = clips
    .map((c, j) =>
      c.remote
        ? ''
        : '<div class="bar">' +
          circle('take:' + j, 'play', 'Play take') +
          '<span>' +
          escapeText(c.title) +
          (c.author === 'guest' ? ' · Guest' : '') +
          '</span>' +
          (group && c.author === 'me' && c.line === null ? btn('publish:' + j, 'Share…') : '') +
          btn('remove:' + j, 'Remove') +
          '</div>',
    )
    .join('');
  return (
    heading(
      'Grown-ups',
      'Family',
      'Your own account appears as Me. Guests can leave a recording without joining.',
    ) +
    '<div class="stack"><div class="panel stack"><h3>Me · On this device</h3><div class="row">' +
    btn('add', icon('mic') + 'New message', 'primary') +
    btn('guest', 'Guest recording') +
    '</div>' +
    '<p>These takes stay in this tab until you reload. Guest takes are never uploaded.</p>' +
    local +
    '</div>' +
    (group
      ? groupPage()
      : '<div class="panel stack"><h3>Family accounts</h3><p>Invite an adult with their own verified email. Only accepted accounts join. This preview never grants board editing rights.</p>' +
        btn('manage', 'Invite or manage family', 'primary') +
        '</div>') +
    btn('go:who', 'Play Who’s That?') +
    '</div>'
  );
}
function familyName() {
  return group.home === actor
    ? 'My family'
    : (group.links.find((l) => l.home === group.home)?.email || 'Shared') + '’s family';
}
function groupPage() {
  const mine = group.home === actor,
    links = group.links;
  const action = (k, title) => btn('family-' + k, title);
  return (
    '<section class="panel stack"><div class="bar"><h2>' +
    escapeText(familyName()) +
    '</h2>' +
    action('refresh', 'Refresh') +
    '</div>' +
    '<p>Signed in as ' +
    escapeText(group.mail) +
    '. Your family sees the part of your email before @. Invitations appear here when the other person signs in. No email is sent.</p>' +
    (mine
      ? action('invite', 'Invite an adult') + action('copy', 'Copy Family link')
      : action('home', 'My family')) +
    group.members
      .map(
        (person) =>
          '<div class="stack"><h3>' +
          escapeText(person.id === actor ? 'Me' : person.name) +
          '</h3>' +
          clips
            .map((c, i) =>
              c.remote && c.author === person.id
                ? '<div class="bar">' +
                  circle('take:' + i, 'play', 'Play message') +
                  escapeText(c.title) +
                  (c.author === actor ? action('delete:' + c.remote, 'Remove') : '') +
                  '</div>'
                : '',
            )
            .join('') +
          '</div>',
      )
      .join('') +
    '</section><div class="panel stack"><h3>Invitations & access</h3>' +
    (links
      .map((l) => {
        const own = l.home === actor;
        return (
          '<div class="row"><span>' +
          escapeText(l.email) +
          ' · ' +
          (l.accepted ? 'Joined' : 'Pending') +
          '</span>' +
          (own
            ? ''
            : action((l.accepted ? 'open:' : 'accept:') + l.id, l.accepted ? 'Open family' : 'Accept')) +
          action(
            'remove:' + l.id,
            l.accepted ? (own ? 'Remove access' : 'Leave') : own ? 'Cancel' : 'Decline',
          ) +
          '</div>'
        );
      })
      .join('') || '<p>No invitations.</p>') +
    group.retired
      .map(
        (m) =>
          '<div class="row">Hidden · ' +
          escapeText(m.title) +
          action('delete:' + m.id, 'Delete my take') +
          '</div>',
      )
      .join('') +
    '<p class="note">Leaving hides your shared takes until you rejoin. You can delete hidden takes here. Your own family and other families are separate.</p>' +
    action('lock', 'Lock controls') +
    action('signout', 'Sign out on this device') +
    '</div>'
  );
}
function client() {
  if (api) return api;
  const { url, key } = window.TINY_SOUNDS_CLOUD;
  api = window.supabase.createClient(url, key, {
    auth: { storageKey: 'tiny-sounds-auth-v1', flowType: 'pkce', detectSessionInUrl: false },
  });
  api.auth.onAuthStateChange((event, session) => {
    if (actor && actor !== session?.user.id) {
      lockFamily();
      close();
      if (page === 'family' || page === 'who') route();
    }
  });
  return api;
}
function signIn() {
  show(
    'Family sign-in',
    '<div class="stack"><p>Use your Tiny Sounds account. For Google, sign in through the <a href="../" target="_blank" rel="noopener">main app</a> in this browser, then return and reopen Family.</p>' +
      '<input id="accountEmail" type="email" autocomplete="email" placeholder="Account email" aria-label="Account email"><input type="password" id="password" autocomplete="current-password" placeholder="Password" aria-label="Password">' +
      btn('family-login', 'Sign in', 'primary') +
      btn('family-create', 'Create account') +
      btn('family-check', 'Check sign-in') +
      '<p id="response" role="status"></p></div>',
  );
}
async function familyRPC(action = 'list', extra = {}) {
  const version = sessionVersion;
  const {
    data: { session },
  } = await client().auth.getSession();
  if (version !== sessionVersion) return;
  if (!session) {
    lockFamily();
    signIn();
    return;
  }
  if (actor && actor !== session.user.id) {
    lockFamily();
    route();
    return;
  }
  const { data, error } = await api.rpc('tiny_family_circle', {
    action,
    family: group?.home || null,
    ...extra,
  });
  if (version !== sessionVersion || page !== 'family') return;
  if (error) throw error;
  actor = session.user.id;
  group = { ...data, mail: session.user.email };
  clips = clips.filter((c) => !c.remote);
  for (const m of group.messages)
    clips.push({ remote: m.id, author: m.author, title: m.title, line: null });
  close();
  render();
  if (action === 'invite') toast('Invitation ready. Ask them to open Family within seven days.');
}
async function samples(audio) {
  const length = Math.min(128000, Math.floor(audio.duration * 16000));
  const offline = new OfflineAudioContext(1, length, 16000);
  const s = offline.createBufferSource();
  s.buffer = audio;
  s.connect(offline.destination);
  s.start();
  const raw = (await offline.startRendering()).getChannelData(0);
  const pcm = Int16Array.from(raw, (x) => Math.round(Math.max(-1, Math.min(1, x)) * 32767));
  let binary = '';
  for (const byte of new Uint8Array(pcm.buffer)) binary += String.fromCharCode(byte);
  return btoa(binary);
}
async function takeAudio(c) {
  if (!c.remote) return c.audio;
  const { data, error } = await api.rpc('tiny_family_circle', {
    action: 'listen',
    family: group.home,
    entry: c.remote,
  });
  if (error) throw error;
  const pcm = new Int16Array(Uint8Array.from(atob(data), (x) => x.charCodeAt(0)).buffer);
  const b = ctx.createBuffer(1, pcm.length, 16000);
  b.copyToChannel(
    Float32Array.from(pcm, (x) => x / 32768),
    0,
  );
  return b;
}
function manage() {
  const a = 3 + Math.floor(Math.random() * 5),
    b = 2 + Math.floor(Math.random() * 4);
  guestChallenge = a + b;
  show(
    'For grown-ups',
    '<form class="stack" id="access"><label>What is ' +
      a +
      ' + ' +
      b +
      '?</label><input aria-label="Answer" id="answer" inputmode="numeric" required autocomplete="off">' +
      btn('family-unlock', 'Continue', 'primary') +
      '<p id="response" role="status"></p></form>',
  );
  $('#access').onsubmit = (e) => {
    e.preventDefault();
    familyAction('unlock');
  };
}
async function familyAction(action, id) {
  if (pending || page !== 'family') return;
  pending = true;
  try {
    if (action === 'unlock') {
      if (Number($('#answer').value) !== guestChallenge) throw Error('Try again.');
      return await familyRPC();
    }
    if (action === 'login' || action === 'create') {
      const email = $('#accountEmail').value.trim(),
        password = $('#password').value;
      if (!email || !password) throw Error('Enter an email and password.');
      const { data, error } = await client().auth[action === 'login' ? 'signInWithPassword' : 'signUp']({
        email,
        password,
      });
      if (error) throw error;
      if (!data.session) throw Error('Check your email to verify, then sign in here.');
    }
    if (action === 'check' || action === 'login' || action === 'create') return await familyRPC();
    if (!group) return;
    if (action === 'signout') {
      const { error } = await api.auth.signOut({ scope: 'local' });
      if (error) throw error;
      action = 'lock';
    }
    if (action === 'lock') {
      lockFamily();
      return route();
    }
    if (action === 'copy') {
      const url = new URL('./#family', location.href).href;
      try {
        await navigator.clipboard.writeText(url);
        toast('Copied. Share with the invited adult.');
      } catch {
        show('Family link', '<p>' + escapeText(url) + '</p>');
      }
      return;
    }
    if (action === 'invite')
      return show(
        'Invite an adult',
        '<div class="stack"><p>Use their sign-in email. They can create their account later. Ask them to open this preview → Family within seven days. After accepting, they can hear all shared messages here and add or remove their own.</p><input id="recipient" type="email" placeholder="Email" aria-label="Invitation email">' +
          btn('family-send', 'Create invitation', 'primary') +
          '<p id="response"></p></div>',
      );
    if (action === 'send')
      return await familyRPC('invite', { address_input: $('#recipient').value.trim() });
    if (action === 'home') return await familyRPC('list', { family: actor });
    if (action === 'open')
      return await familyRPC('list', { family: group.links.find((l) => l.id === id).home });
    if (action === 'share') {
      const c = clips[Number(id)];
      if (c?.author !== 'me' || c.line !== null) return;
      if (
        !confirm(
          'Upload this message to ' +
            familyName() +
            '? Current and future members can listen until you remove it.',
        )
      )
        return;
      const version = sessionVersion,
        recording = await samples(c.audio);
      if (version === sessionVersion)
        await familyRPC('share', { recording, caption: c.title.slice(0, 38) });
      return;
    }
    if (['accept', 'delete', 'remove'].includes(action)) {
      if (
        !confirm(
          {
            accept:
              'Join this family? Members will see your email name and any messages you choose to share.',
            delete: 'Delete your shared recording?',
            remove:
              'Remove this invitation or membership? Shared messages from this member will be hidden.',
          }[action],
        )
      )
        return;
      return await familyRPC(action, { entry: id });
    }
    await familyRPC();
  } catch (err) {
    const msg = err.message || 'Connect to the internet and try again.';
    if ($('#response')) $('#response').textContent = msg;
    else toast(msg);
  } finally {
    pending = false;
  }
}
