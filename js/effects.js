/* Interactive effects.

   The ideas come from React Bits (https://reactbits.dev, Copyright (c) 2026 David Haz,
   MIT + Commons Clause): Waves, SpotlightCard, CountUp, FlowingMenu and
   VariableProximity. The site is plain JavaScript with no React and no build step, so
   each one is written fresh here, cut down to what the page uses.

   Everything on this page works with this file missing. The trace falls back to the
   drawn SVG, the numbers are already in the markup, and rows and cards keep their own
   hover styles. */
(function(){
  'use strict';

  const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const canHover = window.matchMedia('(hover: hover) and (pointer: fine)');
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  /* ---- live trace (Waves) --------------------------------------------------------
     The line behaves like the muscle under an electrode. Left alone it carries a slow
     resting trace. Move across it and it fires where you are; press and the burst
     travels outward. It is scenery, not a reading: nothing here touches the impedance
     card, which only ever shows what a glove reports. */
  function liveTrace(host, svg, opt){
    const line = svg && svg.querySelector('polyline');
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if(!host || !line || !ctx) return;

    const box = svg.viewBox.baseVal;
    const pts = line.getAttribute('points').trim().split(/\s+/).map(p => p.split(',').map(Number));
    const rest = pts[0][1];

    canvas.className = 'fx-trace';
    canvas.setAttribute('aria-hidden', 'true');
    svg.after(canvas);

    const STEP = 3;
    let w = 0, h = 0, base = 0, tall = 0, burst = 0, period = opt.period, env = new Float32Array(0);
    let flow = 0, clock = 0, drive = 0, raf = 0, last = 0, onScreen = false;
    let rings = [];
    const ptr = { x: 0, inside: false, lastX: null, lastY: 0 };

    // Height of the drawn trace at a distance along it, wrapping at the end.
    function shape(x){
      const u = ((x % period) + period) % period / period * box.width;
      let i = 1;
      while(i < pts.length - 1 && pts[i][0] < u) i++;
      const a = pts[i - 1], b = pts[i];
      const t = b[0] === a[0] ? 0 : (u - a[0]) / (b[0] - a[0]);
      return (a[1] + (b[1] - a[1]) * t - rest) / box.height;
    }

    function measure(){
      const cw = canvas.clientWidth, ch = canvas.clientHeight;
      if(!cw || !ch) return false;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      if(cw !== w || ch !== h){
        w = cw; h = ch;
        env = new Float32Array(Math.ceil(w / STEP) + 2);
      }
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      // On a phone the panel is a tall stack with the reading card across the bottom, so
      // the trace takes the strip under the card, where a finger can see what it does.
      const narrow = opt.strip && w < 700;
      const size = narrow ? 200 : h;
      base = narrow ? h - 46 : h * opt.baseline;
      tall = size * opt.height;
      burst = size * opt.burst;
      period = narrow ? opt.period * 0.55 : opt.period;
      return true;
    }

    function step(dt){
      clock += dt;
      flow += dt * opt.speed;
      drive *= Math.exp(-dt / 0.16);
      const fade = Math.exp(-dt / 0.55);
      rings = rings.filter(r => (r.age += dt) < 1.1);
      for(let i = 0; i < env.length; i++){
        const x = i * STEP;
        let target = 0;
        if(ptr.inside){
          const d = (x - ptr.x) / opt.reach;
          target = Math.exp(-d * d) * clamp(0.16 + drive, 0, 1);
        }
        for(const r of rings){
          const d = (Math.abs(x - r.x) - r.age * 620) / 60;
          target = Math.max(target, Math.exp(-d * d) * (1 - r.age / 1.1));
        }
        env[i] = Math.max(env[i] * fade, target);
      }
    }

    function path(){
      ctx.beginPath();
      for(let i = 0; i < env.length; i++){
        const x = i * STEP;
        let y = base + shape(x + flow) * tall;
        if(env[i] > 0.004 && !reducedQuery.matches){
          const buzz = Math.sin(x * 0.21 + clock * 31) * Math.sin(x * 0.083 - clock * 17)
                     + 0.6 * Math.sin(x * 0.47 - clock * 43);
          y += env[i] * buzz * burst;
        }
        if(i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
    }

    function draw(){
      ctx.clearRect(0, 0, w, h);
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      path();
      ctx.strokeStyle = 'rgba(95,191,143,' + opt.quiet + ')';
      ctx.stroke();
      // Second pass lights only the part that is firing.
      let peak = 0;
      const glow = ctx.createLinearGradient(0, 0, w, 0);
      for(let k = 0; k <= 32; k++){
        const e = env[Math.min(env.length - 1, Math.round(k / 32 * w / STEP))] || 0;
        peak = Math.max(peak, e);
        glow.addColorStop(k / 32, 'rgba(142,216,183,' + (e * opt.lit).toFixed(3) + ')');
      }
      if(peak > 0.01){ ctx.strokeStyle = glow; ctx.stroke(); }
    }

    function frame(now){
      raf = 0;
      const dt = clamp((now - last) / 1000, 0.001, 0.05);
      last = now;
      step(dt);
      draw();
      run();
    }
    function run(){
      if(raf || !onScreen || document.hidden || !w || reducedQuery.matches) return;
      raf = requestAnimationFrame(frame);
    }
    function wake(){
      last = performance.now();
      // Reduced motion gets the trace drawn once, standing still.
      if(reducedQuery.matches){ env.fill(0); if(w) draw(); return; }
      run();
    }

    host.addEventListener('pointermove', e => {
      const r = canvas.getBoundingClientRect();
      const x = e.clientX - r.left;
      if(ptr.lastX !== null){
        const moved = Math.hypot(x - ptr.lastX, e.clientY - ptr.lastY);
        drive = Math.min(1, drive + moved * 0.012);
      }
      ptr.x = x; ptr.lastX = x; ptr.lastY = e.clientY; ptr.inside = true;
    }, { passive: true });
    host.addEventListener('pointerdown', e => {
      const x = e.clientX - canvas.getBoundingClientRect().left;
      rings.push({ x: x, age: 0 });
      if(rings.length > 4) rings.shift();
    }, { passive: true });
    const leave = () => { ptr.inside = false; ptr.lastX = null; };
    host.addEventListener('pointerleave', leave);
    host.addEventListener('pointercancel', leave);

    new ResizeObserver(() => {
      if(!measure()) return;
      host.classList.add('fx-live');
      draw();
      wake();
    }).observe(canvas);
    new IntersectionObserver(es => {
      onScreen = es[es.length - 1].isIntersecting;
      if(onScreen) wake();
    }).observe(canvas);
    document.addEventListener('visibilitychange', wake);
    reducedQuery.addEventListener('change', wake);
  }

  const hero = document.getElementById('heroScope');
  if(hero) liveTrace(hero, hero.querySelector('.ec-hero-trace'), {
    period: 1200, speed: 46, baseline: 0.74, height: 0.52, burst: 0.15, reach: 95, strip: true, quiet: 0.24, lit: 0.7
  });
  const emgCard = document.querySelector('.ec-card-trace');
  if(emgCard) liveTrace(emgCard, emgCard.querySelector('svg'), {
    period: 340, speed: 30, baseline: 0.38, height: 0.56, burst: 0.17, reach: 60, quiet: 0.42, lit: 0.95
  });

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
