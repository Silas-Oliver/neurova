import { NETWORK_TIMEOUT_MS, withTimeout } from './account/state.js';

// ---------------- contact form ----------------
// Our own server takes the message, saves it and emails it to us: server/contact. It also
// limits how many one visitor may send, which nothing in the browser could.
// Also carries a therapist's license to us: sharing/therapist.js.
export async function postMessage(note){
  const res = await fetch(window.NEUROVA_CONTACT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(note)
  });
  if(!res.ok) throw Object.assign(new Error('Contact server answered ' + res.status), { status: res.status });
}

const contactForm = document.getElementById('contactForm');

export function startContactForm(){
  if(contactForm){
    const nameEl = document.getElementById('contactName');
    const emailEl = document.getElementById('contactEmail');
    const msgEl = document.getElementById('contactMessage');
    const trapEl = document.getElementById('contactCompany');
    const statusEl = document.getElementById('contactStatus');
    const submitBtn = document.getElementById('contactSubmit');
    const MAX_MESSAGE = 2000;
    let sending = false;
    // The message last tried and the id it went under. One that timed out may still have
    // arrived, so trying the same message again has to count as the same one.
    let draft = null;

    function setStatus(text, kind){
      statusEl.textContent = text || '';
      statusEl.className = 'contact-status' + (kind ? ' is-' + kind : '');
    }
    // Under the field it is about, and brought into view with it.
    function fail(text, el){
      el.after(statusEl);
      setStatus(text, 'err');
      el.setAttribute('aria-invalid', 'true');
      el.setAttribute('aria-describedby', 'contactStatus');
      el.focus({ preventScroll: true });
      el.parentElement.scrollIntoView({ block: 'nearest' });
    }
    function clearStatus(){
      setStatus('');
      if(statusEl.nextElementSibling !== submitBtn) submitBtn.before(statusEl);
      [nameEl, emailEl, msgEl].forEach(el => {
        el.removeAttribute('aria-invalid');
        el.removeAttribute('aria-describedby');
      });
    }

    // Any typing starts something new: an error is being fixed, and "Sent." would read as
    // though this message had already gone.
    [nameEl, emailEl, msgEl].forEach(el => el.addEventListener('input', clearStatus));
    window.addEventListener('neurova:page', e => {
      if(e.detail.page !== 'contact') clearStatus();
    });

    contactForm.addEventListener('submit', async e => {
      e.preventDefault();
      if(sending) return;
      clearStatus();

      // Filled only by a script. Report success and drop it -- telling a bot it failed
      // just invites it to retry with the field left blank.
      if(trapEl.value){
        contactForm.reset();
        setStatus('Sent. Every message is read directly, and a reply will go to the address you gave.', 'ok');
        return;
      }

      const name = nameEl.value.trim();
      const email = emailEl.value.trim();
      const message = msgEl.value.trim();

      if(!name) return fail('Add your name, so it is clear who this is from.', nameEl);
      // The browser's own check catches the slips, such as two dots; the pattern asks for a full domain.
      if(!emailEl.checkValidity() || !/^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(email)) return fail('That email address does not look right, and a reply would not reach you.', emailEl);
      if(!message) return fail('Write a message first.', msgEl);
      if(message.length > MAX_MESSAGE) return fail(`Keep it under ${MAX_MESSAGE.toLocaleString()} characters. This one is ${message.length.toLocaleString()}.`, msgEl);
      if(message.length < 10) return fail('Add a bit more than that — a sentence or two is plenty.', msgEl);
      // Held still while it goes, so nothing can be added that would not be in it.
      const hold = on => [nameEl, emailEl, msgEl].forEach(el => { el.readOnly = on; });
      sending = true;
      hold(true);
      submitBtn.setAttribute('aria-disabled', 'true');
      submitBtn.textContent = 'Sending…';

      const text = JSON.stringify([name, email, message]);
      try{
        if(!draft || draft.text !== text) draft = { text, id: crypto.randomUUID() };
        await withTimeout(postMessage({ id: draft.id, name, email, message }), NETWORK_TIMEOUT_MS);
        contactForm.reset();
        draft = null;
        setStatus('Sent. Every message is read directly, and a reply will go to the address you gave.', 'ok');
      }catch(err){
        console.error('Contact message not sent:', err);
        setStatus(err.status === 429 ? 'You have reached today\'s message limit. Try again tomorrow.'
          : 'That did not send. Check your connection and try again.', 'err');
      }

      sending = false;
      hold(false);
      submitBtn.removeAttribute('aria-disabled');
      submitBtn.textContent = 'Send message';
    });
  }
}

