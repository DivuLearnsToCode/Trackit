Run: drag this folder onto https://app.netlify.com/drop (or use Vercel / GitHub Pages),
then open the HTTPS link on your phone. Sensors and GPS do not work from a local file.
Android install: deploy the whole folder over HTTPS, open its URL in Chrome, then
choose Install app from Chrome's menu. The manifest, icons, and service worker make
Stride installable and cache the app shell for offline launch. Map tiles need internet;
GPS activity recording and step tracking remain available offline.
Step counting starts automatically where browser permissions allow. On iPhone, tap the
page once to grant motion access. Keep Stride open with the screen on; browsers pause
web pages in the background, so reliable locked-screen counting needs a native app.
Calibrate: walk 100 counted steps, then adjust Sensitivity in Settings.
Accounts: enable Email provider in Supabase Auth and add the deployed Vercel URL to
the Auth Site URL and Redirect URLs (including the app path used by password reset).
The browser uses the publishable key; keep row-level security enabled on userdata.
