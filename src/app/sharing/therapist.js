import { NETWORK_TIMEOUT_MS, account, withTimeout } from '../account/state.js';
import { errorBlock, reportAuthError } from '../account/errors.js';
import { esc, focusOn } from '../account/shell.js';
import { postMessage } from '../contact.js';
import { emailStep, needsEmailStep, startEmailStep, wireEmailStep } from './confirm-email.js';
import { sendLicense, sharing, withdrawLicense } from './store.js';

// ---------------- becoming a verified therapist ----------------
//
// The license is saved for us to check and a note about it goes to our mailbox, the same way
// a contact message does. We approve it by hand: server/firestore/README.md.
const form = { open: false, busy: false, error: '', id: '', values: { name: '', clinic: '', state: '', license: '' } };

const FIELDS = [
  ['name', 'Name on your license', 80, 'name'],
  ['clinic', 'Clinic', 120, 'organization'],
  ['state', 'State', 40, 'address-level1'],
  ['license', 'License number', 40, 'off']
];

export function forgetTherapistForm(){
  Object.assign(form, { open: false, busy: false, error: '', id: '', values: { name: '', clinic: '', state: '', license: '' } });
}

export function drawTherapist(){
  const slot = document.getElementById('therapistSlot');
  if(!slot) return;
  const record = sharing.therapist, status = record && record.status;
  const card = (title, text, rest) => `<section class="auth-card account-card share-card" aria-labelledby="therapistTitle">
      <h2 id="therapistTitle" tabindex="-1">${title}</h2>
      <p class="share-text">${text}</p>${rest || ''}</section>`;
  const button = (id, label, kind) => `<div class="auth-actions"><button type="button" class="btn ${kind}" id="${id}" ${form.busy ? 'disabled' : ''}>${label}</button></div>`;

  if(status === 'approved'){
    slot.innerHTML = card('Verified therapist', `${esc(record.name)}, ${esc(record.clinic)}. Patients see this label beside your name.`);
    return;
  }
  if(status === 'waiting'){
    slot.innerHTML = card('Your license is being checked', `${esc(record.name)}, ${esc(record.clinic)}. The verified label appears here once it has been.`,
      errorBlock(form.error) + button('licenseBackBtn', form.busy ? 'Withdrawing…' : 'Withdraw', 'btn-ghost'));
    document.getElementById('licenseBackBtn').addEventListener('click', () => withdraw(false));
    return;
  }
  if(status){
    slot.innerHTML = card("Your license couldn't be verified", 'Check the details against your license and send them again.',
      errorBlock(form.error) + button('licenseBackBtn', form.busy ? 'Please wait…' : 'Try again', 'btn-primary'));
    document.getElementById('licenseBackBtn').addEventListener('click', () => withdraw(true));
    return;
  }
  const title = "Follow your patients' recovery";
  if(!form.open){
    slot.innerHTML = card(title, 'Verify your license to get started.', button('licenseOpenBtn', 'Verify my license', 'btn-ghost'));
    document.getElementById('licenseOpenBtn').addEventListener('click', () => {
      form.open = true;
      if(!form.values.name) form.values.name = account.currentUser.displayName || '';
      if(startEmailStep('license', drawTherapist)) return;
      drawTherapist();
      focusOn('license-name');
    });
    return;
  }
  if(needsEmailStep('license')){
    slot.innerHTML = card(title, 'Verify your license to get started.', `<div class="auth-actions">${emailStep()}</div>`);
    wireEmailStep(drawTherapist, () => { drawTherapist(); focusOn('license-name'); });
    return;
  }
  slot.innerHTML = card(title, "These are checked against your state's public license records.", `
    <form id="licenseForm">
      ${FIELDS.map(([key, label, most, fill]) => `<div class="form-group">
        <label for="license-${key}">${label}</label>
        <input type="text" id="license-${key}" maxlength="${most}" autocomplete="${fill}" value="${esc(form.values[key])}" required ${form.busy ? 'readonly' : ''}>
      </div>`).join('')}
      <div id="licenseMessage">${errorBlock(form.error)}</div>
      <div class="auth-actions">
        <button type="submit" class="btn btn-primary" id="licenseSendBtn" ${form.busy ? 'disabled' : ''}>${form.busy ? 'Sending…' : 'Send for checking'}</button>
        <button type="button" class="btn btn-ghost" id="licenseCancelBtn" ${form.busy ? 'disabled' : ''}>Cancel</button>
      </div>
    </form>`);
  FIELDS.forEach(([key]) => {
    const field = document.getElementById('license-' + key);
    field.addEventListener('input', () => { form.values[key] = field.value; form.id = ''; });
  });
  document.getElementById('licenseCancelBtn').addEventListener('click', () => { forgetTherapistForm(); drawTherapist(); focusOn('licenseOpenBtn'); });
  document.getElementById('licenseForm').addEventListener('submit', e => { e.preventDefault(); send(); });
}

async function send(){
  const user = account.currentUser, license = {};
  FIELDS.forEach(([key]) => { license[key] = form.values[key].trim().replace(/\s+/g, ' '); });
  const missing = FIELDS.find(([key]) => !license[key]);
  if(missing){ form.values[missing[0]] = ''; form.error = 'Fill in every field.'; drawTherapist(); focusOn('license-' + missing[0]); return; }
  form.busy = true;
  form.error = '';
  drawTherapist();
  // The note first. If the record then fails, pressing again sends the same note under the
  // same id, which the server takes for the one it has. The other way round, a license could
  // be waiting that nobody was told about.
  form.id = form.id || crypto.randomUUID();
  try{
    await withTimeout(postMessage({
      id: form.id, name: license.name, email: user.email,
      message: ['Therapist license to check', '', 'Name: ' + license.name, 'Clinic: ' + license.clinic, 'State: ' + license.state,
        'License: ' + license.license, 'Account id: ' + user.uid].join('\n')
    }), NETWORK_TIMEOUT_MS);
    await sendLicense(license);
    if(account.currentUser !== user) return;
    forgetTherapistForm();
    drawTherapist();
    focusOn('therapistTitle');
  }catch(e){
    if(account.currentUser !== user) return;
    form.busy = false;
    form.error = e.status === 429 ? "You have reached today's limit. Try again tomorrow." : reportAuthError('sendLicense', e);
    drawTherapist();
    focusOn('licenseSendBtn');
  }
}

async function withdraw(again){
  const user = account.currentUser, old = sharing.therapist;
  form.busy = true;
  form.error = '';
  drawTherapist();
  try{
    await withdrawLicense();
    if(account.currentUser !== user) return;
    forgetTherapistForm();
    if(again){ form.open = true; FIELDS.forEach(([key]) => { form.values[key] = old[key]; }); }
  }catch(e){
    if(account.currentUser !== user) return;
    form.busy = false;
    form.error = reportAuthError('withdrawLicense', e);
  }
  drawTherapist();
  focusOn(again ? 'license-name' : 'licenseOpenBtn', 'licenseBackBtn');
}
