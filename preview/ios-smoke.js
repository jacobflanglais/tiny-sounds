// Injected only in the disposable simulator build. No microphone or account access.
(async () => {
  const report = { ok: false };
  try {
    const fits = () => document.documentElement.scrollWidth <= innerWidth;
    const visit = (name) => {
      history.replaceState(null, '', '#' + name);
      route();
      if (!fits()) throw Error('Overflow in ' + name);
    };
    visit('garden');
    report.seed = !!$('.seed');
    discover('duck');
    render();
    report.flower = !!$('[data-do="bloom:duck"]');
    visit('story');
    story = [18, 22, 25];
    wholeStory = true;
    render();
    report.story =
      $('article').innerText.includes('wheelbarrow') &&
      $('article').innerText.includes('sock') &&
      document.querySelectorAll('.chapter').length === 4;
    visit('who');
    clips = ['guest-1', 'guest-2', 'me'].map((author) => ({ author, title: author, line: null }));
    render();
    report.voices = document.querySelectorAll('.speaker').length === 3 && fits();
    report.recorder =
      !!window.tinyPlay && typeof window.Capacitor.Plugins.SoundRecorder?.start === 'function';
    report.board =
      !!$('.return-board') && (await (await fetch('../board.html')).text()).includes('Open Play preview');
    report.google = typeof window.Capacitor.Plugins.GoogleLogin?.open === 'function';
    // Render a real excerpt through the same mixer without needing a hardware output device.
    ctx = new OfflineAudioContext(1, 44100, 44100);
    output = ctx.createGain();
    output.connect(ctx.destination);
    const clip = await buffer('willow');
    report.willow = clip.duration;
    report.theo = (await buffer('theo')).duration;
    report.supplement = (await buffer('willow-more')).duration;
    report.cow = (await buffer('cow')).duration;
    play(25, null, turn, 8, 'willow');
    await new Promise((resolve) => setTimeout(resolve, 50));
    const rendered = await ctx.startRendering();
    report.audio = clip.duration > 94 && rendered.getChannelData(0).some((x) => Math.abs(x) > 0.001);
    report.ok =
      report.seed &&
      report.flower &&
      report.story &&
      report.voices &&
      report.recorder &&
      report.google &&
      report.board &&
      report.audio;
  } catch (err) {
    report.error = String(err);
    report.stack = err.stack;
  }
  await window.Capacitor.Plugins.Filesystem.writeFile({
    directory: 'CACHE',
    path: 'preview.json',
    data: JSON.stringify(report),
    encoding: 'utf8',
  });
})();
