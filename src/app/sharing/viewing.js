import { chart } from '../data/chart.js';
import { renderDataAuthBanner } from '../account/panel.js';
import { initDataChart } from '../data/page.js';

// ---------------- looking at someone else's results ----------------
//
// The Data page shows one person's history: mine, or for as long as that page stays open,
// that of someone who has let me in.
export const viewing = { uid: '', name: '' };

export function viewResultsOf(share){
  viewing.uid = share.owner;
  viewing.name = share.ownerName;
  chart.dataMetricKey = null;
  drawHeading();
  renderDataAuthBanner();
  window.Neurova.goToPage('data');
}

export function stopViewing(){
  if(!viewing.uid) return false;
  viewing.uid = viewing.name = '';
  chart.dataMetricKey = null;
  drawHeading();
  renderDataAuthBanner();
  return true;
}

let ownIntro = '';
function drawHeading(){
  const title = document.querySelector('#page-data h1'), intro = title.nextElementSibling;
  ownIntro = ownIntro || intro.textContent;
  title.textContent = viewing.uid ? viewing.name + "'s recovery" : 'Recovery data';
  intro.textContent = viewing.uid ? 'Every recovery test ' + viewing.name + ' has saved. You can view them, not change them.' : ownIntro;
}

export function startViewing(){
  window.addEventListener('neurova:page', e => { if(e.detail.page && e.detail.page !== 'data') stopViewing(); });
  document.addEventListener('click', e => {
    if(e.target.closest('#stopViewingBtn') && stopViewing()){
      initDataChart();
      document.querySelector('#page-data h1').focus();
    }
  });
}
