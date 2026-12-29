import { account, accountPanel, defaultAuthMode, rememberHasAccount } from './state.js';
import { renderAccountPanel, renderDataAuthBanner } from './panel.js';
import { loadSavedCalibrationForCurrentUser, profile } from './profile.js';
import { completeEmailLinkSignIn, emailLink } from './email-link.js';
import { focusAccountPanel } from './sign-in.js';
import { renderGuestUpsells } from './guest.js';
import { summary } from './summary.js';
import { forgetSharing } from '../sharing/store.js';
import { forgetTherapistForm } from '../sharing/therapist.js';
import { forgetEmailStep } from '../sharing/confirm-email.js';
import { stopViewing } from '../sharing/viewing.js';

export function startAccount(){
  if(account.firebaseReady && account.auth){
    renderGuestUpsells();
    account.auth.onAuthStateChanged(async user => {
      if(account.settingUp) await account.settingUp;
      // The terms can have been turned down meanwhile, and the new account undone.
      if(user !== account.auth.currentUser) return;

      const previousUid = account.currentUser ? account.currentUser.uid : null;
      account.currentUser = user;
      const newUid = user ? user.uid : null;
      if(newUid !== previousUid){
        // Nothing the last person left on this page may carry over to the next one.
        emailLink.authFlow = 'credentials'; emailLink.usePasswordFallback = false; emailLink.onboardStep = 0;
        account.confirmingDelete = false; account.deleteBusy = false; account.deleteError = ''; account.needsReauth = false;
        account.guestUpgrading = false; account.guestLeave = ''; account.exportBusy = false; account.accountError = '';
        profile.cachedProfile = null; account.calibLoadFailed = false;
        forgetSharing(); forgetTherapistForm(); forgetEmailStep(); stopViewing();
        summary.accountSummary = null; summary.accountSummaryPending = false; summary.summaryRead++;
      }
      if(user){ account.authNotice = ''; account.authDraft = { name: '', email: '' }; }
      else account.authMode = defaultAuthMode();
      account.authError = '';
      account.authBusy = false;
      const hadFocus = accountPanel.contains(document.activeElement);
      renderAccountPanel();
      if(account.initialAuthResolved && (hadFocus || newUid !== previousUid)) focusAccountPanel();
      renderDataAuthBanner();
      renderGuestUpsells();
      // See resetCalibration's comment: going from nobody to someone keeps what the glove
      // holds.
      if(newUid !== previousUid && window.Neurova.resetCalibration) window.Neurova.resetCalibration(previousUid === null);
      if(window.Neurova.onAccountChange) window.Neurova.onAccountChange();
      // Signing in or out changes whose history the Data page should be showing.
      if(window.Neurova.refreshDataPage) window.Neurova.refreshDataPage();
      if(user) loadSavedCalibrationForCurrentUser();

      if(user && !user.isAnonymous) rememberHasAccount();

      // From here a missing user really does mean signed out, so the pages that were
      // waiting to know can be decided. An emailed sign-in link is finished first, because
      // until it is, the answer is about to change.
      if(!account.initialAuthResolved){
        account.initialAuthResolved = true;
        completeEmailLinkSignIn().catch(() => false)
          .then(handled => {
            window.Neurova.settleIdentity(handled ? 'account' : null);
            renderGuestUpsells();   // drawn above before it was certain nobody is signed in
          });
      } else {
        window.Neurova.settleIdentity();
      }
    });
  } else {
    renderAccountPanel();
    renderDataAuthBanner();
    renderGuestUpsells();
    window.Neurova.settleIdentity();
  }
}

