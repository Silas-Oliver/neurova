window.Neurova = window.Neurova || {};

// ---------------- what the home page is told ----------------
//
// The home page is a React app (src/home) and owns its own markup, so nothing in src/app
// writes to it. This holds the few facts it needs from the glove and the account,
// and tells it when one changes. `connecting` is true while a connection is being made, and
// `reading` is null until a glove has reported a value. `baseline` is the one saved to the
// account, in ohms. `account` only counts changes of user and saved sessions, as a signal
// to reload the history.
window.Neurova.home = (function(){
  let state = { connected: false, connecting: false, reading: null, baseline: null, account: 0 };
  const listeners = new Set();
  return {
    get: () => state,
    set(patch){
      state = Object.assign({}, state, patch);
      listeners.forEach(fn => fn());
    },
    subscribe(fn){
      listeners.add(fn);
      return () => listeners.delete(fn);
    }
  };
})();
