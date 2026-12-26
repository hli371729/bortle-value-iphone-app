# Bortle

An iPhone app (iOS 17+) that estimates the Bortle class where you are and finds darker parks, campgrounds and beaches nearby.

## Put it on your iPhone

1. Open `Bortle.xcodeproj` in Xcode 16 or later.
2. Select the Bortle target, then Signing & Capabilities. Choose your team and change the bundle identifier from `com.example.bortle` to something of your own.
3. Plug in your iPhone, choose it at the top of the window, and press Run.
4. If asked, turn on Developer Mode on the phone (Settings, Privacy & Security) and trust your certificate (Settings, General, VPN & Device Management).

With a free Apple account the app stops opening after 7 days. Press Run again to renew it.

## Tests

`swift test` checks the atlas decoder, the Bortle conversion and the dark area search.

## Data

- Sky brightness: [Light Pollution Atlas 2025](https://djlorenz.github.io/astronomy/lp/) by David Lorenz, downloaded in the app. The author asks sites not to present the maps as Bortle readings, so the app labels its Bortle number as its own estimate. Ask him before publishing the app.
- Land mask: made from [Natural Earth](https://www.naturalearthdata.com/), public domain.
- Places: Apple Maps.
