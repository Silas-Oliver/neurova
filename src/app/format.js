// Three significant figures, which is as much as a skin reading means: 870 Ω, 15.2 kΩ,
// 752 kΩ, 1.20 MΩ. The one way a resistance is written anywhere on the site.
export function fmtOhms(v){
  if(typeof v !== 'number' || !isFinite(v)) return '—';
  const size = Math.abs(v);
  if(size >= 999500) return (v / 1e6).toPrecision(3) + ' MΩ';
  if(size >= 999.5) return (v / 1e3).toPrecision(3) + ' kΩ';
  return Math.round(v) + ' Ω';
}
window.Neurova.formatOhms = fmtOhms;

// A verdict the way it is written everywhere. The glove's NO_CONTACT is "None", as on the
// meter and on the Specs page.
export function verdictLabel(verdict){
  const v = String(verdict);
  return v === 'NO_CONTACT' ? 'None' : v.charAt(0) + v.slice(1).toLowerCase();
}
window.Neurova.verdictLabel = verdictLabel;
