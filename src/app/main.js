// Everything the site does outside the home page: the glove, the tests, the Data page, the
// account and moving between pages. scripts/app.mjs joins these files into the one script the
// page loads, /js/shared.js. README.md in this folder says what is where.
//
// Each part only defines things when it is loaded, and is then started below, in this order.
// Three do more, and are safe to load at any time after the first: home-state.js makes
// window.Neurova, which the rest add to, so it stays first; dev/capture.js starts watching
// for errors in an unlocked browser; account/state.js opens Firebase.
import './home-state.js';
import './dev/capture.js';
import './motion.js';
import './format.js';
import './account/state.js';
import './account/panel.js';
import './account/profile.js';
import './account/sessions.js';
import './account/sign-in.js';
import { showBuild } from './build.js';
import { startPages } from './pages.js';
import { startDev } from './dev/unlock.js';
import { startGloveNotice } from './glove/bluetooth.js';
import { startConnect } from './glove/connect.js';
import { startMenu } from './tests/menu.js';
import { startFlex } from './tests/flex.js';
import { startEmg } from './tests/emg.js';
import { startCalibration } from './tests/calibration.js';
import { startContactTest } from './tests/contact.js';
import { startRecoveryView } from './tests/recovery-view.js';
import { startRecoveryTest } from './tests/recovery.js';
import { startChart } from './data/chart.js';
import { startDataPage } from './data/page.js';
import { startAccount } from './account/watch.js';
import { startContactForm } from './contact.js';
import { startInvite } from './sharing/invite.js';
import { startSharing } from './sharing/panel.js';
import { startViewing } from './sharing/viewing.js';

showBuild();
startPages();
startDev();
startGloveNotice();
startConnect();
startMenu();
startFlex();
startEmg();
startCalibration();
startContactTest();
startRecoveryView();
startRecoveryTest();
startChart();
startDataPage();
startInvite();
startSharing();
startViewing();
startAccount();
startContactForm();

// The home page starts before this script and waits for it.
window.dispatchEvent(new Event('neurova:ready'));
