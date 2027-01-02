'use strict';
window.localEdition = true;
window.familyWebRoot = 'https://jacobflanglais.github.io/tiny-sounds/';
function setupOffline() {
  const panels = panelHistory(
    () => !$('#parents').hidden,
    name => showSettingsTab(name, true, true),
    () => $('#back').click(),
  );
  panels.visit(settingsTab);
  for (const name of settingsTabs)
    $('#tab-' + name).addEventListener('click', () => panels.visit(name));
  $('#back').addEventListener('click', () => {
    panels.clear();
    panels.visit(settingsTab);
  });
  const explore = document.createElement('button');
  explore.id = 'explore-activities';
  explore.type = 'button';
  explore.innerHTML =
    '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" fill="none" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M16 8l-2 6-6 2 2-6z"/></svg>Explore';
  function openActivities(adult) {
    const inGrownups = !$('#parents').hidden;
    if (adult !== inGrownups || findMode || storyMode || bedtimeEndsAt) return;
    stopSound();
    try {
      sessionStorage.setItem(
        'tiny-activity-limits',
        JSON.stringify({
          volume: targetOutputGain(),
          quiet: prefs.calmMode || prefs.highContrast,
          gate: gateSetting.checked,
          adult,
          dark: document.documentElement.classList.contains('night'),
          highContrast: prefs.highContrast,
        }),
      );
    } catch {
      notify('Could not apply the player settings. Please reopen Tiny Sounds.');
      return;
    }
    location.replace('./preview/index.html#' + (adult ? 'settings' : 'games'));
  }
  explore.onclick = () => openActivities(false);
  $('#play').append(explore);
  const settings = document.createElement('div');
  settings.className = 'settings-block';
  settings.innerHTML =
    '<h3>Explore</h3><p class="helper">Choose activity sounds, matching levels and narrators, or manage family recordings.</p>' +
    '<button type="button" id="activity-settings" class="button light">Activity settings &amp; family</button>';
  settings.querySelector('button').onclick = () => openActivities(true);
  $('#panel-settings').prepend(settings);
  $('#export-board').textContent = 'Save to Files';
  const previous = document.createElement('button');
  previous.type = 'button';
  previous.className = 'button light';
  previous.textContent = 'Previous versions';
  previous.onclick = async () => {
    await $('#open-account').onclick();
    const history = $('#history-controls');
    if (history.hidden) {
      $('#account').close();
      $('#backup-status').textContent =
        'No previous versions available. Use Save to Files to keep a separate backup.';
    } else history.scrollIntoView({ block: 'nearest' });
  };
  $('#backup-actions').append(previous);
  const help = document.createElement('p');
  help.className = 'helper';
  help.textContent =
    'Signed up with Google? Choose Continue with Google here too. For password resets, open the web app in Safari.';
  $('#sync-login').append(help);
  $('#offline-status').textContent =
    'Tiny Sounds for iOS · ' + document.querySelector('meta[name="app-version"]').content;
}
window.exportNativeBackup = async (file) => {
  const { BoardMedia, Filesystem, Share } = window.Capacitor.Plugins;
  if (BoardMedia) return (await BoardMedia.saveBackup({ json: await file.text() })).saved;
  const path = 'tiny-sounds-' + Date.now() + '.json';
  const { uri } = await Filesystem.writeFile({
    directory: 'CACHE',
    path,
    data: await file.text(),
    encoding: 'utf8',
  });
  try {
    await Share.share({ title: 'Save your Tiny Sounds backup', files: [uri] });
  } finally {
    await Filesystem.deleteFile({ directory: 'CACHE', path }).catch(() => {});
  }
};
