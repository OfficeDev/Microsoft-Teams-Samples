# Meetings Details Tab dependency maintenance

The server expands Adaptive Card JSON with `adaptivecards-templating` and sends
it using Teams `CardFactory.adaptiveCard`. It does not render cards in a browser,
so the unused `adaptivecards` renderer (and its vulnerable Swiper peer) has been
removed. Keep the `adaptive-expressions` override for `fast-xml-parser` 4.5.7
until the upstream dependency supplies a patched 4.x version.

Validate the server with `npm ci && node build.js`. The client is a separate
application: run `npm ci --legacy-peer-deps && npm run build` from `client`.
The client uses Create React App 5 (webpack 5) to remove the unpatched `ip`
dependency from its development server.

The client build requires Node.js 18.17+ (18.x) or 20.5+; use a supported LTS release.

Use npm 8.3.0 or newer for client dependencies so the security overrides in
`package.json` are honored.
