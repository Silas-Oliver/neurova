// Focuses the first of these that is on the page. Redrawing a panel drops focus to the
// top of the document, so whoever pressed a button in it would have to start over.
export function focusOn(...ids){
  const el = ids.map(id => document.getElementById(id)).find(Boolean);
  if(el) el.focus();
}

// Shared frame for every signed-out and onboarding screen, so they cannot drift apart.
// These screens build markup by string, so any value a person typed has to be escaped
// on the way in. They are all values the signed-in user entered themselves, so nobody
// else is at risk — but an address containing a quote would still break the markup.
export function esc(v){
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function authShell(inner, opts){
  const o = opts || {};
  return `
    <div class="auth-split${o.minimal ? ' auth-minimal' : ''}${o.extra ? ' ' + o.extra : ''}">
      <div class="auth-split-form">
        <a class="auth-brand" href="#home" data-nav="home" aria-label="Neurova home">
          <svg width="24" height="24" class="brand-mark" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="6" cy="12" r="3" stroke="currentColor" stroke-width="1.6"/>
            <circle cx="18" cy="12" r="3" stroke="currentColor" stroke-width="1.6"/>
            <path d="M9 12H15" stroke="currentColor" stroke-width="1.6"/>
          </svg>
          <span>Neurova</span>
        </a>
        ${inner}
      </div>
      ${o.minimal ? '' : `<div class="auth-split-art"><img src="img/login-art.jpg" alt="" decoding="async" loading="lazy"></div>`}
    </div>`;
}
