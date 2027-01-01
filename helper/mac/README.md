# Neurova Helper for Mac

Firefox, Zen and the other browsers built on Firefox give websites no Bluetooth. This small
menu bar app finds the glove over Bluetooth and passes its lines to the site, and the site's
commands back. Chrome and Edge don't need it, and neither does a USB cable.

1. Run `./build.sh`. It makes `build/Neurova Helper.app`, for Intel and Apple Silicon.
2. Open the app, click the hand in the menu bar and choose **Open Neurova**. That opens the
   site with `?helper` in your usual browser, which then offers Bluetooth from that day on.
   For another browser, go to `https://neurovatech.me/?helper` in it once.
3. The first time, allow Bluetooth when macOS asks, and allow access to apps on this device
   when the browser asks.

It listens on this computer only (`127.0.0.1:47811`), answers only neurovatech.me, keeps
nothing, and switches its radio search off when the site lets go of the glove.

To test without a glove, run the program inside the app with `--pretend --local`, which also
answers the site at `http://localhost`.

The app is signed for the computer that built it. Giving it to other people needs Apple's
paid developer signature, or macOS will refuse to open it.
