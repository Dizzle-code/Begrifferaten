// Shared by the app (transport.ts) and the CI connection check (scripts/p2p-check.mjs).

/** Peers only find each other with the same app id. Changing it splits old and new versions. */
export const APP_ID = 'begrifferaten-p2p-v1'

/**
 * How many public signalling servers to use per network. Every server is a separate
 * chance to find each other, so a few being down doesn't matter. All devices pick the
 * same servers (derived from APP_ID), so there's always overlap.
 */
export const REDUNDANCY = { nostr: 10, torrent: 5, mqtt: 4 }
