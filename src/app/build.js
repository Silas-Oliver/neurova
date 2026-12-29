// ---------------- build identifier ----------------
//
// Taken out of the ?v= this script was loaded with, not written here as a literal. The whole point
// of showing it is to answer "am I looking at a stale page", and a hardcoded string
// cannot answer that -- it would be served from the same cache as everything else
// and would confidently report whatever version it was cached alongside. Reading it
// back off the URL the browser actually fetched means the number shown is, by
// construction, the build running in this tab.
//
// document.currentScript is only set while the script first runs; by the time any handler
// runs it is null, which is why this is read here rather than where it is used.
const BUILD = (function(){
  try{
    const self = document.currentScript
      || document.querySelector('script[src*="shared.js"]');
    const m = self && /[?&]v=([^&"']+)/.exec(self.getAttribute('src') || '');
    return m ? decodeURIComponent(m[1]) : 'unversioned';
  }catch(e){ return 'unversioned'; }
})();
window.Neurova.build = BUILD;

export function showBuild(){
  document.querySelectorAll('[data-version]').forEach(el => { el.textContent = BUILD; });

  // Also on the console, so it can be read off a phone over remote inspection, or
  // quoted in a bug report, without hunting for the footer.
  try{ console.info('Neurova build ' + BUILD); }catch(e){}
}

