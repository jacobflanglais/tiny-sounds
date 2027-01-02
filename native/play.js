'use strict';
// Only the Play test scheme includes this adapter. Use the signed app's plugins.
window.tinyPlay = {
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
boardLink.href = '../board.html';
boardLink.textContent = 'Board';
boardLink.className = 'return-board';
boardLink.onclick = (event) => {
  if (clips.some((c) => !c.remote) && !confirm('Return to the board? Temporary takes will be cleared.'))
    event.preventDefault();
};
document.querySelector('header small').replaceWith(boardLink);
