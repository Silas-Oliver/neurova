// ---------------- bluetooth or cable ----------------
// Asked only where both can be had: Chrome and Edge on a computer, and Firefox with our helper. The
// browser's own list of gloves opens straight after, and it needs a click to do so: the
// click on one of these buttons is that click.
//
// Resolves to 'bluetooth', 'cable', or null for somebody who backed out.
let open = null;

export function askHowToConnect(){
  if(open) return Promise.resolve(null);
  const dialog = open = document.createElement('dialog');
  dialog.className = 'consent-modal connect-ask';
  dialog.setAttribute('aria-labelledby', 'connectAskTitle');
  dialog.innerHTML = `
    <h3 id="connectAskTitle">Bluetooth or USB cable?</h3>
    <div class="connect-ask-ways">
      <button type="button" class="btn btn-primary" value="bluetooth">Bluetooth</button>
      <button type="button" class="btn btn-primary" value="cable">USB cable</button>
    </div>
    <button type="button" class="btn btn-ghost" value="">Cancel</button>`;
  const trigger = document.activeElement;
  document.body.appendChild(dialog);
  dialog.showModal();
  window.Neurova.setGrowOrigin?.(dialog, trigger);

  return new Promise(resolve => {
    const leave = () => dialog.close('');
    dialog.addEventListener('click', e => {
      const button = e.target.closest('button');
      if(button) dialog.close(button.value);
    });
    // Only a press that starts outside the card backs out.
    dialog.addEventListener('mousedown', e => {
      const box = dialog.getBoundingClientRect();
      if(e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) leave();
    });
    // Back or Forward leaves the page this was asked on, which is the same as Cancel.
    window.addEventListener('neurova:page', leave);
    dialog.addEventListener('close', () => {
      window.removeEventListener('neurova:page', leave);
      dialog.remove();
      open = null;
      resolve(dialog.returnValue || null);
    });
  });
}
