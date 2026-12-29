import { account } from './state.js';
import { emailOf } from './user.js';

// ---------------- consent gate ----------------
//
// Shown when someone is about to create an account, and only then. Logging in does not
// raise it, because the agreement was given once already and asking again on every
// visit trains people to click past it. Guest sign-in does not raise it either: it
// creates no name, no address and nothing anyone could be held to.
//
// The version strings are what make the record meaningful. "They agreed" is worth very
// little on its own; "they agreed to version 1.0 on this date" is a fact that survives
// the documents being rewritten later.
export const TERMS_VERSION = '1.0';
export const PRIVACY_VERSION = '2026-11-17';
const PENDING_CONSENT_KEY = 'neurovaPendingConsent';

let consentOpen = false;

// Resolves true when both boxes are ticked and the person confirms, false if they back
// out. Callers await it and simply do nothing on false.
// trigger is the control that set this off, used only to point the panel's growth
// at it. Everything still works when it is omitted -- the panel grows from its own
// centre, which is what the CSS falls back to.
export function requireConsent(trigger){
  if(consentOpen) return Promise.resolve(false);
  consentOpen = true;

  return new Promise(resolve => {
    const backdrop = document.createElement('div');
    backdrop.className = 'consent-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'consentTitle');
    backdrop.innerHTML = `
      <div class="consent-modal">
        <h3 id="consentTitle">Before you create an account</h3>
        <p class="consent-sub">Two things to agree to. Both open in a new tab.</p>

        <label class="consent-row" for="consentTerms">
          <input type="checkbox" id="consentTerms">
          <span>I agree to the <a href="terms.html" target="_blank" rel="noopener">Terms of Service</a>.</span>
        </label>

        <label class="consent-row" for="consentPrivacy">
          <input type="checkbox" id="consentPrivacy">
          <span>I have read the <a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a>.</span>
        </label>

        <p class="consent-hint" id="consentHint" role="status" aria-live="polite"></p>

        <div class="consent-actions">
          <button type="button" class="btn btn-primary" id="consentAccept">Agree and continue</button>
          <button type="button" class="btn btn-ghost" id="consentCancel">Cancel</button>
        </div>
      </div>`;

    document.body.appendChild(backdrop);

    // After the append, so the panel has been laid out and has a box to measure --
    // before it, every rect would be zero and the origin would land in the corner.
    if(window.Neurova.setGrowOrigin){
      window.Neurova.setGrowOrigin(backdrop.querySelector('.consent-modal'), trigger);
    }

    const termsBox = backdrop.querySelector('#consentTerms');
    const privacyBox = backdrop.querySelector('#consentPrivacy');
    const hint = backdrop.querySelector('#consentHint');
    const boxes = [termsBox, privacyBox];

    const previouslyFocused = document.activeElement;
    termsBox.focus();

    function close(result){
      consentOpen = false;
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('neurova:page', onPage);
      backdrop.remove();
      // Put focus back where it was, or the page is left with focus on <body> and a
      // keyboard user has to tab in from the top again.
      if(previouslyFocused && previouslyFocused.focus) {
        try{ previouslyFocused.focus(); }catch(e){}
      }
      resolve(result);
    }

    // Clearing the nudge the moment a box is ticked matters more than it looks: the
    // outline is the only thing on screen saying what is wrong, and leaving it up on a
    // box that has since been ticked is worse than never showing it.
    boxes.forEach(b => b.addEventListener('change', () => {
      if(b.checked){
        b.closest('.consent-row').classList.remove('is-missing');
        b.removeAttribute('aria-invalid');
      }
      if(boxes.every(x => x.checked)){
        hint.classList.remove('is-shown');
        hint.textContent = '';
      }
    }));

    backdrop.querySelector('#consentAccept').addEventListener('click', () => {
      const missing = boxes.filter(b => !b.checked);
      if(missing.length){
        // Filled in only now, because a live region is announced when its text changes.
        hint.textContent = 'Tick both to continue.';
        hint.classList.add('is-shown');
        missing.forEach(b => {
          b.setAttribute('aria-invalid', 'true');
          const row = b.closest('.consent-row');
          // Restart the animation rather than let a second click be silent: removing
          // the class, forcing a reflow and re-adding it is the only reliable way to
          // replay a CSS animation on an element that already has it.
          row.classList.remove('is-missing');
          void row.offsetWidth;
          row.classList.add('is-missing');
        });
        missing[0].focus();
        return;
      }
      close(true);
    });

    backdrop.querySelector('#consentCancel').addEventListener('click', () => close(false));

    // Clicking the dimmed area backs out, but only when the click started there --
    // without the target check, releasing the mouse outside the card after selecting
    // text inside it would close the dialog.
    backdrop.addEventListener('mousedown', e => { if(e.target === backdrop) close(false); });

    function onKey(e){
      if(e.key === 'Escape'){ e.preventDefault(); close(false); return; }
      if(e.key !== 'Tab') return;
      // Keep focus inside the dialog. Without this, tabbing past the last button lands
      // on the sign-in form behind the backdrop, which is still fully interactive.
      const focusable = backdrop.querySelectorAll('a[href], button, input[type="checkbox"]');
      if(!focusable.length) return;
      const first = focusable[0], last = focusable[focusable.length - 1];
      if(e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
      else if(!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
    }
    document.addEventListener('keydown', onKey, true);
    // Back or Forward leaves the form this belongs to, which is the same as Cancel.
    function onPage(e){ if(e.detail.page !== 'account') close(false); }
    window.addEventListener('neurova:page', onPage);
  });
}

// Written after the account exists, because there is nowhere to put it before then.
// Merged rather than set, so it cannot clobber a profile write racing alongside it,
// and fire-and-forget, because a failed consent write must not strand someone who has
// just successfully created an account.
export function recordConsent(uid){
  if(!account.db || !uid) return;
  account.db.collection('users').doc(uid).set({
    termsVersion: TERMS_VERSION,
    privacyVersion: PRIVACY_VERSION,
    termsAcceptedAt: firebase.firestore.FieldValue.serverTimestamp()
  }, { merge: true }).catch(err => console.error('Consent record failed:', err));
}

// The email-link route collects consent before the account exists -- the link still has
// to be followed first. The address that agreed is kept, and the record is written once
// that same address has an account, so nobody else using this browser is recorded as
// having agreed.
export function rememberPendingConsent(email){
  try{ localStorage.setItem(PENDING_CONSENT_KEY, email.toLowerCase()); }catch(e){}
}
export function flushPendingConsent(user){
  try{
    const agreed = localStorage.getItem(PENDING_CONSENT_KEY);
    localStorage.removeItem(PENDING_CONSENT_KEY);
    if(agreed && agreed === emailOf(user).toLowerCase()) recordConsent(user.uid);
  }catch(e){ /* storage unavailable */ }
}
