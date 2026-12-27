/*! Light on the test menu's cards.

   After SpotlightCard in React Bits (https://reactbits.dev, Copyright (c) 2026 David Haz,
   MIT + Commons Clause). The home page uses the real component; the test menu is still
   plain JavaScript, so this is a small version written for it. The menu works the same
   with this file missing.

   One listener for every card. A card starts to catch the light a little before the
   pointer reaches it, so moving along a row reads as one light passing over it. */
(function(){
  'use strict';

  const canHover = window.matchMedia('(hover: hover) and (pointer: fine)');

  const page = document.getElementById('page-test-menu');
  const cards = Array.from(document.querySelectorAll('#page-test-menu .menu-option'));
  if(cards.length && canHover.matches){
    const NEAR = 90;
    let px = 0, py = 0, queued = false, present = false;
    cards.forEach(c => c.classList.add('fx-card'));
    const light = () => {
      queued = false;
      for(const c of cards){
        const r = c.getBoundingClientRect();
        const x = px - r.left, y = py - r.top;
        const gap = Math.hypot(Math.max(0, -x, x - r.width), Math.max(0, -y, y - r.height));
        const on = present && r.width && !c.disabled ? Math.pow(Math.max(0, 1 - gap / NEAR), 2) : 0;
        if(on){
          c.style.setProperty('--lx', x.toFixed(1) + 'px');
          c.style.setProperty('--ly', y.toFixed(1) + 'px');
        }
        const next = on.toFixed(2);
        if(c.dataset.lit !== next){ c.dataset.lit = next; c.style.setProperty('--lo', next); }
      }
    };
    const queue = () => { if(!queued && page.classList.contains('page-active')){ queued = true; requestAnimationFrame(light); } };
    window.addEventListener('pointermove', e => {
      if(e.pointerType === 'touch') return;
      px = e.clientX; py = e.clientY; present = true; queue();
    }, { passive: true });
    window.addEventListener('scroll', () => { if(present) queue(); }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { present = false; queue(); });
  }
})();
