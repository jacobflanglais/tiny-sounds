'use strict';
// Bound to the current document. An edge swipe never traverses WebKit history,
// which can contain a previous Grownups page or a sign-in callback.
function panelHistory(canSwipe, show, exit) {
  let entries = [], cursor = -1, start;
  const clear = () => {
    entries = [];
    cursor = -1;
    start = null;
  };
  const visit = (name) => {
    start = null;
    if (name === entries[cursor]) return;
    entries.splice(cursor + 1, Infinity, name);
    if (entries.length > 40) entries.shift();
    cursor = entries.length - 1;
  };
  const allowed = () => !document.hidden && !document.querySelector('dialog[open]') && canSwipe();
  document.addEventListener('touchstart', e => {
    start = null;
    if (e.touches.length !== 1 || !allowed() ||
        e.target.closest('input,textarea,select,canvas,video,[draggable=true],[contenteditable],#gear,[data-do=adultHold],[data-do=echoHold]')) return;
    for (let n = e.target; n && n !== document.body; n = n.parentElement)
      if (n.scrollWidth > n.clientWidth && /auto|scroll/.test(getComputedStyle(n).overflowX)) return;
    const {clientX:x, clientY:y} = e.touches[0];
    if (x <= 24 || x >= innerWidth - 24) start = {x,y,delta:x <= 24 ? -1 : 1};
  }, {passive:true});
  document.addEventListener('touchmove', e => {
    if (start && (e.touches.length !== 1 || Math.abs(e.touches[0].clientY - start.y) > 36)) start = null;
  }, {passive:true});
  document.addEventListener('touchcancel', () => { start = null; });
  document.addEventListener('touchend', e => {
    const touch = start;
    start = null;
    if (!touch || !allowed() || e.touches.length || !e.changedTouches.length) return;
    const dx = touch.x - e.changedTouches[0].clientX;
    const dy = touch.y - e.changedTouches[0].clientY;
    if (touch.delta * dx < 64 || Math.abs(dx) < 2 * Math.abs(dy)) return;
    const next = cursor + touch.delta;
    if (next < 0) exit?.();
    else if (next < entries.length) {
      cursor = next;
      show(entries[cursor]);
    }
  }, {passive:true});
  return {visit, clear};
}
