'use strict';
// Activities share the signed board's native plugins and playback limits.
window.tinyPlay = {
  limits: (() => {
    try {
      return JSON.parse(sessionStorage.getItem('tiny-activity-limits')) || {};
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
boardLink.textContent = 'Board';
boardLink.className = 'return-board';
boardLink.onclick = (event) => {
  event.preventDefault();
  if (clips.some((c) => !c.remote) && !confirm('Return to the board? Temporary takes will be cleared.'))
    return;
  stop();
  location.replace(boardLink.href);
};
document.querySelector('header small').replaceWith(boardLink);

// Authenticate once for microphone use during a foreground activity session.
let recordingApproved = false;
let verifying = false;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) recordingApproved = false;
});
window.tinyPlay.allowRecording = async function () {
  if (this.limits.gate === false || recordingApproved) return true;
  if (verifying) return false;
  verifying = true;
  try {
    const result = await window.Capacitor.Plugins.ParentGate.check({
      dark: !!this.limits.dark,
      highContrast: !!this.limits.highContrast,
    });
    recordingApproved = result?.approved === true && !document.hidden;
    return recordingApproved;
  } catch {
    toast('Could not open the grown-up check. Try again.');
    return false;
  } finally {
    verifying = false;
  }
};
