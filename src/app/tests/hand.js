import { prefersReducedMotion } from '../motion.js';
import { tests } from './state.js';

// The hand, palm up. There is a picture for every fiftieth of the way from flat to a fist,
// counted as the strip on the finger counts it: the bend of all three joints together. So
// half way is a hand that is half bent, and a score of 60% is shown as 60%.
const HAND = { src: 'img/hand-poses.webp', last: 50, perRow: 8, w: 430, h: 559 };
const handAt = new Map(), handMove = new Map();
let handPictures = null, handLoading = false;
export function loadHand(){
  if(handLoading) return;
  handLoading = true;
  // The sheet is opened once and then cut from that. Cutting from an <img> opens the whole
  // sheet again for every picture, which froze the page for seconds.
  fetch(HAND.src).then(r => r.blob()).then(file => createImageBitmap(file)).then(sheet =>
    Promise.all(Array.from({ length: HAND.last + 1 }, (_, i) =>
      createImageBitmap(sheet, (i % HAND.perRow) * HAND.w, Math.floor(i / HAND.perRow) * HAND.h, HAND.w, HAND.h))).then(pictures => {
      sheet.close();
      handPictures = pictures;
      handAt.forEach((closed, el) => drawHand(el, closed));
      if(tests.appState === 'RECOVERY') enterHand();
    })).catch(() => { handLoading = false; });
}
// One whole picture at a time. Mixing two leaves a ghost of a finger beside each finger.
export function drawHand(el, closed){
  handAt.set(el, closed);
  if(!handPictures){ if(tests.appState === 'RECOVERY') loadHand(); return; }
  const pen = el.getContext('2d');
  pen.clearRect(0, 0, el.width, el.height);
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(handPictures[Math.round(closed * HAND.last)], 0, 0, el.width, el.height);
}
// As quick as a real hand answering the cue: under half a second from resting to a fist.
export function moveHand(el, closed){
  const to = Math.round(Math.max(0, Math.min(1, closed)) * HAND.last) / HAND.last;
  const from = handAt.has(el) ? handAt.get(el) : to, start = performance.now(), ms = 200 + 300 * Math.abs(to - from);
  cancelAnimationFrame(handMove.get(el));
  if(prefersReducedMotion || from === to){ drawHand(el, to); return; }
  const step = now => {
    const t = Math.min(1, Math.max(0, now - start) / ms);
    drawHand(el, t < 1 ? from + (to - from) * t * t * (3 - 2 * t) : to);
    if(t < 1) handMove.set(el, requestAnimationFrame(step));
  };
  handMove.set(el, requestAnimationFrame(step));
}
// Rises into place as its screen opens, landing as the page finishes scrolling to it.
export function enterHand(){
  if(!handPictures) return;
  document.getElementById('recoveryPose').animate(prefersReducedMotion ? [{ opacity: 0 }, { opacity: 1 }]
    : [{ opacity: 0, transform: 'translateY(44px)' }, { opacity: 1, offset: 0.4 }, { opacity: 1, transform: 'none' }],
    { duration: prefersReducedMotion ? 200 : 420, delay: 80, fill: 'backwards', easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' });
}
