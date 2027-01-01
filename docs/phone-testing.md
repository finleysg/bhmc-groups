# Testing on real phones

This runs the production image in Docker on your Mac, and phones on the same Wi-Fi open it over HTTPS. Browsers allow offline use only over HTTPS, so `pnpm dev` isn't enough.

## Start

1. Run `pnpm phone`.
2. Run `scutil --get LocalHostName` to see your Mac's name. Below, `<mac>` stands for that name.

The site is at `https://<mac>.local:3402`. Sign-in codes go to Mailpit at http://localhost:28025 on the Mac. `pnpm phone:stop` stops the site.

## Trust the certificate, once per phone

Caddy makes its own certificate authority, and its key stays in a Docker volume on your Mac. Remove the certificate from the phone when you have finished testing.

- **iPhone:** In Safari, open `http://<mac>.local:3403/root.crt` and allow the download. Install it in **Settings > General > VPN & Device Management**. Then turn it on in **Settings > General > About > Certificate Trust Settings**.
- **Android:** In Chrome, download `http://<mac>.local:3403/root.crt`. In Settings, search for **CA certificate** and install the file.

## Offline trial

Do this three times: in Safari on an iPhone, from the home screen on the same iPhone, and in Chrome on an Android phone. Safari and the home screen app store their data separately, so each has to be opened online first.

1. Open `https://<mac>.local:3402`. For the home screen run, use **Share > Add to Home Screen**, then open it from there.
2. Tap **Try offline scoring** and wait for **Ready to use offline**. No account is needed.
3. Turn on airplane mode, and check that Wi-Fi is off too.
4. Enter 18 holes, including an X.
5. Force quit the browser or app.
6. Open the site again, still in airplane mode, and tap **Try offline scoring**.

### Without an iPhone

Safari on a Mac uses the same browser engine, so it catches many of the same problems. It doesn't replace the iPhone test, because iOS manages memory and storage in its own way.

1. Open `http://<mac>.local:3403/root.crt`, add it to Keychain Access, open it there, and set **Trust** to **Always Trust**.
2. Follow the steps above in Safari, but run `pnpm phone:stop` instead of using airplane mode, and quit Safari with Command-Q.

### Result

It passes if all 18 scores are there. Write down the phone, its system version, and the lines above the scorecard, whether it passes or not. **Start over** clears the scorecard for another run.
