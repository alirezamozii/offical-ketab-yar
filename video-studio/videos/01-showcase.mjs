/**
 * Bookzi — Short Showcase Clip (v3.0 Alias)
 * Routes cleanly to the flagship library feature clip using the modular v3.0 engine.
 */
import { runFeatureClip } from './features.mjs';

export default async function runShowcase01(opts = {}) {
  return runFeatureClip('feat-01-library', opts);
}
