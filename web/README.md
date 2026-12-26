# Bortle (web)

Estimates the Bortle class where you are and finds darker places nearby. Works offline once an area is saved.

It is plain HTML, CSS and JavaScript with no build step. Put the folder on any HTTPS host, such as GitHub Pages. Location and offline mode don't work from a file opened directly.

When you change a file, raise the `shell-v2` number in `sw.js` so phones pick up the whole new version together.

Tests: `node --test`

Data: [Light Pollution Atlas 2025](https://djlorenz.github.io/astronomy/lp/) by David Lorenz, OpenStreetMap through the Overpass API, and Natural Earth. Moon and events: [Astronomy Engine](https://github.com/cosinekitty/astronomy) (MIT), with meteor shower peaks from the International Meteor Organization.
