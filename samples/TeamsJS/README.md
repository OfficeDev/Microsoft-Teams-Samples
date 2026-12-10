# TeamsJS sample dependency requirements

Samples with a `serialize-javascript` 7 override require Node.js 20 or later,
including when installing development dependencies. Follow each sample's
`package.json` engine constraint when it is more restrictive. In particular,
`tab-channel-group/spfx` requires Node.js 22.14 or later in the 22.x release line
and uses SPFx 1.21.1 with the TypeScript 5.3 compiler.

The serialization override also covers older copies used by Rollup, webpack,
and Mocha. Keep it when updating their parent dependencies until all resolved
copies are patched. The `jsonwebtoken` 9 overrides prevent legacy transitive
dependencies from reinstalling versions that accept unsupported key types.

For samples that include both npm and Yarn lockfiles, keep `overrides` and
`resolutions` consistent and update both lockfiles when changing these pins.
