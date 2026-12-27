/**
 * Bookzi — 90s Trailer (v3.0 Alias)
 * Forwards to the upgraded modular 01-trailer-90s.mjs composition.
 */
import runTrailer90s from './01-trailer-90s.mjs';

export default async function runLegacyTrailerAlias(opts = {}) {
  return runTrailer90s(opts);
}
