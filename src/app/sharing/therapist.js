// Therapists have a site of their own, clinics/, where they verify their license and see their
// patients. The accounts are the same ones, so an invite made here can be accepted there.
export const CLINICS = 'https://clinics.neurovatech.me/';

export function drawTherapist(){
  const slot = document.getElementById('therapistSlot');
  if(!slot) return;
  slot.innerHTML = `<section class="auth-card account-card share-card" aria-labelledby="therapistTitle">
      <h2 id="therapistTitle">Follow your patients' recovery</h2>
      <p class="share-text">Verify your license to get started.</p>
      <div class="auth-actions"><a class="btn btn-ghost" href="${CLINICS}">Open Neurova for Clinics</a></div>
    </section>`;
}
