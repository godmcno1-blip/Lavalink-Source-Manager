export const GODLINK_VERSION = "1.0.0";
export const GODLINK_SEMVER = {
  semver: GODLINK_VERSION,
  major: 1,
  minor: 0,
  patch: 0,
  preRelease: null as string | null,
  build: null as string | null,
};

export const GODLINK_BANNER = String.raw`
   ______           ____      _       __
  / ____/___  ____/ / /   (_)___  / /__
 / / __/ __ \/ __  / /   / / __ \/ //_/
/ /_/ / /_/ / /_/ / /___/ / / / / ,<
\____/\____/\__,_/_____/_/_/ /_/_/|_|

  GodLink by JoydeepMCPE
  Powered by JoydeepMCPE
  A Node.js rewrite compatible with the Lavalink v4 protocol.
  Built on top of, and in credit to, the original Lavalink project
  (https://github.com/lavalink-devs/Lavalink), licensed under the MIT License.
`;

export const GODLINK_NOTICE =
  "GodLink is an independent, ground-up Node.js implementation of the Lavalink v4 " +
  "protocol, created for compatibility with existing Lavalink client libraries. " +
  "It is not built from Lavalink's Java/Kotlin source. The Lavalink name, protocol " +
  "design, and original project are copyright their respective authors " +
  "(https://github.com/lavalink-devs/Lavalink) under the MIT License; this notice " +
  "preserves that attribution as required by the license.";
