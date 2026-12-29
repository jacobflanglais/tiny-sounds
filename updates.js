'use strict';
// The installed document can be older than its controller after another window updates.
async function setupOffline() {
  const version = document.querySelector('meta[name="app-version"]').content;
  const status = $('#offline-status'), banner = $('#update-banner'), button = $('#refresh-app');
  const check = $('#check-update'), label = $('#update-label');
  const sw = navigator.serviceWorker;
  let registration, checking = false, applying = false, reloading = false, changed = false;
  let previous = sw?.controller, timeout;
  const observed = new WeakSet();
  const report = text => { status.textContent = text + ' · ' + version; };
  const ready = () => Boolean(changed || registration?.waiting);
  const busy = () => syncAdapter.busy() || document.querySelector('dialog[open]') ||
    recordingPending || activeSources.size || ($('#parents').hidden && (storyMode || findMode || bedtimeEndsAt)) ||
    document.hidden || document.activeElement?.matches('input,textarea');
  function display(message) {
    const installing = registration?.installing;
    banner.hidden = !ready() && !installing && !applying;
    button.hidden = !ready() || applying;
    button.disabled = applying;
    check.textContent = applying ? 'Updating…' : ready() ? 'Update now' : installing ? 'Downloading…' : checking ? 'Checking…' : 'Check for updates';
    check.disabled = checking || applying || Boolean(installing) || (!ready() && !navigator.onLine);
    label.textContent = applying ? 'Applying update…' : ready() ? 'A new version is ready.' : 'Downloading Tiny Sounds…';
    if (!storageOK) return report('Storage unavailable. Changes cannot be saved');
    report(message || (applying ? 'Updating…' : ready() ? 'Update ready' : !navigator.onLine ?
      'Offline · Updates unavailable' : installing ? 'Downloading…' : checking ? 'Checking…' : 'Up to date'));
  }
  function reload() {
    if (reloading) return;
    clearTimeout(timeout);
    if (busy()) {
      applying = false;
      display('Update ready when you finish');
      return;
    }
    reloading = true;
    location.reload();
  }
  function apply() {
    if (!ready() || applying) return;
    if (busy()) { notify('Finish playing or editing before updating.'); return; }
    applying = true;
    display();
    if (changed) return reload();
    registration.waiting.postMessage({type:'SKIP_WAITING'});
    timeout = setTimeout(() => {
      if (sw.controller !== previous) return reload();
      applying = false;
      display('Update delayed. Try again');
    }, 8000);
  }
  function maybeApply() {
    display();
    if (ready() && $('#parents').hidden && !busy()) apply();
  }
  function observe() {
    const worker = registration.installing;
    if (!worker || observed.has(worker)) return;
    observed.add(worker);
    display();
    worker.addEventListener('statechange', () => {
      if (worker.state === 'redundant') display('Download failed. Try again');
      else if (worker.state === 'installed') setTimeout(maybeApply, 0);
      else display();
    });
  }
  async function checkNow() {
    if (!registration || checking || applying) return;
    if (ready()) return maybeApply();
    if (!navigator.onLine) return display();
    checking = true;
    display();
    let error;
    try {
      await registration.update();
      observe();
    } catch { error = 'Could not check for updates. Try again'; }
    finally { checking = false; display(error); }
  }
  check.disabled = true;
  if (!sw) return report('Offline installation unavailable');
  sw.addEventListener('controllerchange', () => {
    const next = sw.controller;
    if (!next || next === previous) return;
    changed = Boolean(previous);
    previous = next;
    if (applying) reload();
    else maybeApply();
  });
  button.onclick = apply;
  check.onclick = async () => {
    if (ready()) return apply();
    await checkNow();
    if (ready() || registration?.installing) $('#parents').scrollTop = 0;
    else notify(status.textContent);
  };
  try {
    registration = await sw.register('./sw.js', {updateViaCache:'none'});
    registration.addEventListener('updatefound', observe);
    observe();
    addEventListener('online', checkNow);
    addEventListener('offline', () => display());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkNow(); });
    addEventListener('pageshow', event => { if (event.persisted) checkNow(); });
    if (registration.installing) display();
    else await checkNow();
  } catch { report('Offline setup failed. Reopen online'); }
}
