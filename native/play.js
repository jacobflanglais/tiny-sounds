'use strict';
// Activities share the signed board's native plugins and playback limits.
window.tinyPlay = {
  limits: (() => {
    try {
      const limits = JSON.parse(sessionStorage.getItem('tiny-activity-limits')) || {};
      // Consume the board's approval once. Reloads keep only playback limits.
      const { adult, ...playback } = limits;
      sessionStorage.setItem('tiny-activity-limits', JSON.stringify(playback));
      return limits;
    } catch {
      return {};
    }
  })(),
  webRoot: 'https://jacobflanglais.github.io/tiny-sounds/',
  async google(api) {
    const { data, error } = await api.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: this.webRoot, skipBrowserRedirect: true },
    });
    if (error) throw error;
    const challenge = new URL(data.url).searchParams.get('code_challenge');
    if (!/^[\w-]{43}$/.test(challenge)) throw Error('Secure sign-in unavailable.');
    const { code } = await window.Capacitor.Plugins.GoogleLogin.open({ challenge });
    const result = await api.auth.exchangeCodeForSession(code);
    if (result.error) throw result.error;
  },
  recorder() {
    const plugin = window.Capacitor.Plugins.SoundRecorder;
    const id = crypto.randomUUID();
    return {
      state: 'inactive',
      mimeType: 'audio/wav',
      async start() {
        this.state = 'starting';
        await plugin.start({ id, seconds: 15 });
        if (this.state === 'starting') this.state = 'recording';
      },
      async level() {
        const { db } = await plugin.level({ id });
        return 10 ** (db / 20);
      },
      cancel() {
        this.state = 'inactive';
        plugin.cancel({ id }).catch(() => {});
      },
      async stop() {
        if (this.state !== 'recording') return;
        this.state = 'inactive';
        try {
          const { audio } = await plugin.stop({ id });
          const bytes = Uint8Array.from(atob(audio), (c) => c.charCodeAt(0));
          this.ondataavailable({ data: new Blob([bytes], { type: this.mimeType }) });
          this.onstop();
        } catch {
          this.onerror();
        }
      },
    };
  },
};
const boardLink = document.createElement('a');
boardLink.href = '../index.html';
boardLink.textContent = 'Play';
boardLink.setAttribute('aria-label', 'Back to Play');
boardLink.className = 'return-board';
boardLink.onclick = (event) => {
  event.preventDefault();
  if (clips.some((c) => !c.remote) && !confirm('Return to Play? Temporary takes will be cleared.'))
    return;
  stop();
  location.replace(boardLink.href);
};
document.querySelector('header small').replaceWith(boardLink);


// Approval lives only while viewing the adult screens. A URL cannot grant access.
const access = window.tinyPlay;
access.panels = panelHistory(
  () => !hold && !verifying && !recording && !pending,
  target => {
    history.replaceState(null, '', '#' + target);
    route();
  },
  () => access.adult ? navigate(returnActivity) : boardLink.click(),
);
access.adult = access.limits.adult === true && location.hash === '#settings';
delete access.limits.adult;
let hold, verifying = false, generation = 0;
function cancelActivityHold() {
  if (!hold) return;
  clearTimeout(hold.timer);
  hold = null;
  document.querySelector('#notice').classList.remove('activity-hold');
  toast('');
}
access.lock = () => {
  cancelActivityHold();
  generation++;
  access.adult = false;
};
async function approveActivity(action) {
  const request = generation;
  verifying = true;
  try {
    if (access.limits.gate !== false) {
      const result = await window.Capacitor.Plugins.ParentGate.check({
        dark: !!access.limits.dark,
        highContrast: !!access.limits.highContrast,
      });
      if (result?.approved !== true) return;
    }
    if (document.hidden || request !== generation) return;
    if (action === 'echoHold') return getTake('imitate', null, true);
    access.panels.clear();
    access.adult = true;
    history.replaceState(null, '', page === 'who' ? '#family' : '#settings');
    route();
  } catch {
    toast('Could not open the grown-up check. Try again.');
  } finally {
    verifying = false;
  }
}
function beginActivityHold(event) {
  const button = event.target.closest('[data-do="adultHold"],[data-do="echoHold"]');
  if (!button || event.repeat || verifying || hold || access.adult || dialog.open) return;
  if (event.type === 'pointerdown') {
    if (!event.isPrimary || event.button !== 0) return;
    button.setPointerCapture(event.pointerId);
  } else if (![' ', 'Enter'].includes(event.key)) return;
  event.preventDefault();
  toast('Keep holding…');
  clearTimeout(message);
  document.querySelector('#notice').classList.add('activity-hold');
  hold = { id:event.pointerId, x:event.clientX, y:event.clientY, timer:setTimeout(() => {
    cancelActivityHold();
    if (button.isConnected && !document.hidden) approveActivity(button.dataset.do);
  }, 3000) };
}
document.addEventListener('pointerdown', beginActivityHold);
document.addEventListener('keydown', beginActivityHold);
document.addEventListener('pointermove', e => {
  if (hold && e.pointerId === hold.id && Math.hypot(e.clientX-hold.x, e.clientY-hold.y)>24) cancelActivityHold();
});
for (const type of ['pointerup','pointercancel','lostpointercapture','keyup']) {
  document.addEventListener(type, e => {
    if (hold && hold.id === e.pointerId) cancelActivityHold();
  });
}
window.addEventListener('blur', cancelActivityHold);
