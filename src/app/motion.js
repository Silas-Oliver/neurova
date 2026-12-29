// ---------------- motion helpers ----------------
//
// Replays the CSS entrance on an element whose text was just rewritten. Changing
// textContent does not restart an animation -- the node is the same node -- so the
// class is removed, a reflow is forced to flush that removal, and it goes back on.
// Reading offsetWidth is what makes this work; without it the browser coalesces the
// remove and the add into no change at all.
//
// Skipped outright under reduced motion: the global CSS rule already collapses the
// duration, but adding and removing classes on every live reading is pointless work
// for someone who has asked not to see it.
export const prefersReducedMotion = window.matchMedia
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function replayLanding(el){
  if(!el || prefersReducedMotion) return;
  el.classList.remove('did-land');
  void el.offsetWidth;
  el.classList.add('did-land');
}
window.Neurova.replayLanding = replayLanding;

// Points a panel's transform-origin at whatever opened it, so it grows out of its
// own trigger. Falls back to the element's middle when there is no trigger to read,
// which is also what the CSS does if this never runs.
function setGrowOrigin(panel, trigger){
  if(!panel) return;
  if(!trigger || !trigger.isConnected || prefersReducedMotion){
    panel.style.removeProperty('--ox');
    panel.style.removeProperty('--oy');
    return;
  }
  const p = panel.getBoundingClientRect();
  const t = trigger.getBoundingClientRect();
  // offsetWidth/Height rather than the rect's: the panel may already be scaled by
  // its own entrance, and a scaled rect would put the origin a few pixels adrift
  // and make the panel visibly slide as it grows.
  const pw = panel.offsetWidth, ph = panel.offsetHeight;
  const left = p.left + (p.width - pw) / 2;
  const top = p.top + (p.height - ph) / 2;
  panel.style.setProperty('--ox', ((t.left + t.width / 2) - left) + 'px');
  panel.style.setProperty('--oy', ((t.top + t.height / 2) - top) + 'px');
}
window.Neurova.setGrowOrigin = setGrowOrigin;
