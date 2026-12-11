Web: Vercel builds the PWA from this folder with `npm run build:web`. Opening that URL
or installing it from the browser still runs the browser version. Browser versions can
be suspended in the background and cannot guarantee locked-screen GPS or step tracking.

Native Android and iOS: use Node 22+, install Android Studio and its SDK for Android,
and install full Xcode 26+ for iOS. Then run `npm install`, `npm run cap:sync`, and open
the Android or iOS project in its IDE. Native activity routes use the OS background
location service and save points on the phone while the screen is locked. Step totals use
native motion sensors and reconcile when Stride returns to the foreground. Grant the
permissions shown when you start tracking. Android shows an ongoing recording
notification. iOS may require changing location access to Always. Install the native app
build separately; a Vercel PWA install cannot gain native background permissions. Test
on real phones before relying on a route recording.

Neither a PWA nor a native app can track while the phone is powered off. iOS also stops
location tracking when the user force-quits the app. Battery saver settings and device
hardware can affect tracking quality.

The manifest, icons, and service worker make the web app installable and cache its shell
for offline launch. Map tiles need internet. Step counting starts automatically where
browser permissions allow. Calibrate: walk 100 counted steps, then adjust Sensitivity in
Settings.
Accounts: enable Email provider in Supabase Auth and add the deployed Vercel URL to
the Auth Site URL and Redirect URLs (including the app path used by password reset).
The browser uses the publishable key; keep row-level security enabled on userdata.
