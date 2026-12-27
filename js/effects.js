/* Interactive effects.

   The ideas come from React Bits (https://reactbits.dev, Copyright (c) 2026 David Haz,
   MIT + Commons Clause): SpotlightCard, CountUp, FlowingMenu and VariableProximity. The
   site is plain JavaScript with no React and no build step, so each one is written fresh
   here, cut down to what the page uses.

   Everything on this page works with this file missing. The numbers are already in the
   markup, and rows and cards keep their own hover styles. */
(function(){
  'use strict';

  const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const canHover = window.matchMedia('(hover: hover) and (pointer: fine)');
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  /* ---- light on the cards (SpotlightCard) ----------------------------------------
     One listener for every card. A card starts to catch the light a little before the
     pointer reaches it, so moving along a row reads as one light passing over it. */
  const cards = Array.from(document.querySelectorAll(
    '.ec-feature-grid .ec-card, .ec-why .ec-card, .ec-step-art, #page-test-menu .menu-option'));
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
    const queue = () => { if(!queued){ queued = true; requestAnimationFrame(light); } };
    window.addEventListener('pointermove', e => {
      if(e.pointerType === 'touch') return;
      px = e.clientX; py = e.clientY; present = true; queue();
    }, { passive: true });
    window.addEventListener('scroll', () => { if(present) queue(); }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { present = false; queue(); });
  }

  /* ---- numbers that count up (CountUp) -------------------------------------------
     Once, the first time each is seen, ending on exactly what the markup says. */
  if(!reducedQuery.matches){
    const io = new IntersectionObserver(entries => entries.forEach(en => {
      if(!en.isIntersecting) return;
      io.unobserve(en.target);
      const node = en.target.firstChild, end = parseInt(node.nodeValue, 10), t0 = performance.now();
      // Frames can stop in a background window, so a timer guarantees the real number.
      const done = setTimeout(() => { node.nodeValue = String(end); }, 1400);
      (function tick(now){
        const t = clamp((now - t0) / 1000, 0, 1);
        node.nodeValue = String(Math.round(end * (1 - Math.pow(1 - t, 4))));
        if(t < 1) requestAnimationFrame(tick); else clearTimeout(done);
      })(t0);
    }), { threshold: 0.6 });
    document.querySelectorAll('#page-home .ec-stat').forEach(el => {
      const node = el.firstChild;
      if(node && node.nodeType === 3 && parseInt(node.nodeValue, 10) >= 10) io.observe(el);
    });
  }

  /* ---- band that follows the row you are on (FlowingMenu) ------------------------ */
  const list = document.querySelector('.ec-list');
  if(list){
    const band = document.createElement('span');
    band.className = 'fx-band';
    band.setAttribute('aria-hidden', 'true');
    list.prepend(band);
    list.classList.add('fx-list');
    let lit = null;
    const place = (top, height, jump) => {
      if(jump) band.style.transition = 'none';
      band.style.transform = 'translateY(' + top + 'px)';
      band.style.height = height + 'px';
      if(jump){ void band.offsetHeight; band.style.transition = ''; }
    };
    const show = (row, y) => {
      if(row === lit) return;
      const top = row.offsetTop, tall = row.offsetHeight;
      if(!lit){
        // Opens from whichever edge the pointer came in by.
        const r = row.getBoundingClientRect();
        const below = y !== undefined && y > r.top + r.height / 2;
        place(below ? top + tall : top, 0, true);
      }else lit.classList.remove('is-lit');
      lit = row;
      row.classList.add('is-lit');
      place(top, tall);
    };
    const hide = y => {
      if(!lit) return;
      const r = lit.getBoundingClientRect();
      const below = y !== undefined && y > r.top + r.height / 2;
      place(below ? lit.offsetTop + lit.offsetHeight : lit.offsetTop, 0);
      lit.classList.remove('is-lit');
      lit = null;
    };
    list.querySelectorAll('.ec-row').forEach(row => {
      row.addEventListener('pointerenter', e => { if(e.pointerType !== 'touch') show(row, e.clientY); });
      row.addEventListener('focus', () => { if(row.matches(':focus-visible')) show(row); });
      row.addEventListener('blur', () => hide());
    });
    list.addEventListener('pointerleave', e => hide(e.clientY));
    window.addEventListener('resize', () => { if(lit) place(lit.offsetTop, lit.offsetHeight, true); });
  }

  /* ---- wordmark that wakes under the pointer (VariableProximity) ----------------- */
  const cta = document.querySelector('.ec-cta');
  const ghost = cta && cta.querySelector('.ec-ghost');
  if(ghost && canHover.matches){
    const letters = Array.from(ghost.textContent).map(ch => {
      const s = document.createElement('span');
      s.textContent = ch;
      return s;
    });
    ghost.setAttribute('aria-hidden', 'true');
    ghost.replaceChildren(...letters);
    let queued = false, x = 0, y = 0;
    cta.addEventListener('pointermove', e => {
      x = e.clientX; y = e.clientY;
      if(queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        const rects = letters.map(l => l.getBoundingClientRect());
        letters.forEach((l, i) => {
          const r = rects[i];
          const d = Math.hypot(x - (r.left + r.width / 2), (y - (r.top + r.height / 2)) * 0.8);
          l.style.setProperty('--near', Math.pow(Math.max(0, 1 - d / 260), 1.5).toFixed(3));
        });
      });
    }, { passive: true });
    cta.addEventListener('pointerleave', () => letters.forEach(l => l.style.setProperty('--near', '0')));
  }
})();
