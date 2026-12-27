/**
 * Bookzi Video Studio v3.0 — Core Unit Tests (node:test, zero dependencies)
 * Verifies pure motion physics, timeline/beat grid, camera rig, transitions,
 * kinetic typography, UI element cropper, audio cue scheduler, and presets.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clamp01,
  lerp,
  cubicBezier,
  springEase,
  springPreset,
  stagger,
  envelope,
  bezierPoint,
  sampleCursorTrack,
  beatPulse,
  createBeatGrid,
  sampleKeyframes,
  createTimeline,
  formatTimecode,
  focusOnRect,
  CAMERA_PRESETS,
  cameraToCssTransform,
  TRANSITION_NAMES,
  renderTransition,
  circleWaveClip,
  faNum,
  faNumComma,
  counterRoll,
  typewriter,
  typewriterSfxTimes,
  triWordFinale,
  logoLockup,
  cropPlateRegion,
  browserFrame,
  phoneMockup,
  bookCover3D,
  floatingStack,
  spotlightMask,
  audioWaveBars,
  toastBanner,
  createAudioCueSheet,
  SFX_TYPES,
} from '../core/index.mjs';
import { resolveRenderProfile, ASPECT_PRESETS, QUALITY_PRESETS } from '../config/presets.mjs';

test('motion primitives: clamp01, lerp, cubicBezier, springs', () => {
  assert.equal(clamp01(-0.5), 0);
  assert.equal(clamp01(1.8), 1);
  assert.equal(lerp(10, 20, 0.25), 12.5);

  const ease = cubicBezier(0.22, 1, 0.36, 1);
  assert.equal(ease(0), 0);
  assert.equal(ease(1), 1);
  assert.ok(ease(0.5) > 0.7, 'apple deceleration should advance quickly');

  assert.equal(springEase(0), 0);
  assert.equal(springEase(1), 1);
  assert.ok(springPreset(0.45, 'bouncy') > 0.9, 'bouncy spring settles fast');
});

test('stagger, envelope & beatPulse are bounded and deterministic', () => {
  assert.equal(stagger(0, 0, 4), 0);
  assert.equal(stagger(1, 3, 4), 1);
  assert.ok(stagger(0.5, 0, 4) >= stagger(0.5, 3, 4));

  assert.equal(envelope(0), 0);
  assert.equal(envelope(0.5), 1);
  assert.equal(envelope(1), 0);

  assert.equal(beatPulse(4.0, 120, 0.02, 10.0), 0);
  assert.ok(beatPulse(10.0, 120, 0.02, 10.0) > 0.015);
});

test('cursor Bézier & multi-waypoint choreography', () => {
  const mid = bezierPoint({ x: 0, y: 0 }, { x: 100, y: 0 }, 0.5, 40);
  assert.ok(Math.abs(mid.x - 50) < 5);
  assert.ok(Math.abs(mid.y) > 5, 'arc should bow perpendicular to chord');

  const steps = [
    { at: 1.0, x: 100, y: 200 },
    { at: 2.0, x: 500, y: 300, click: true },
  ];
  const hidden = sampleCursorTrack(0.2, steps);
  assert.equal(hidden.opacity, 0);

  const clicking = sampleCursorTrack(2.03, steps);
  assert.equal(clicking.clicking, true);
  assert.ok(clicking.ripple && clicking.ripple.x === 500);
});

test('timeline, beat grid, keyframes & range slicing', () => {
  const grid = createBeatGrid(120, 10.0);
  assert.equal(grid.beat(0), 10.0);
  assert.equal(grid.beat(4), 12.0);
  assert.equal(grid.bar(1), 12.0);
  assert.equal(grid.isDownbeat(10.5), true);
  assert.equal(formatTimecode(90, 30), '01:30.00');

  const k = sampleKeyframes(0.5, [
    { at: 0, v: { x: 0, y: 10 } },
    { at: 1, v: { x: 100, y: 30 } },
  ]);
  assert.ok(Math.abs(k.x - 50) < 1e-6);
  assert.ok(Math.abs(k.y - 20) < 1e-6);

  const tl = createTimeline({ fps: 30, bpm: 120, beatDropSec: 10 });
  tl.addScene({ id: 'a1', durationSec: 10, render() {} });
  tl.addScene({ id: 'a2', durationSec: 15, render() {} });
  assert.equal(tl.durationSec, 25);
  assert.equal(tl.totalFrames, 750);
  assert.equal(tl.at(12).scene.id, 'a2');

  const r = tl.resolveFrameRange({ act: 'a2' });
  assert.equal(r.startFrame, 300);
  assert.equal(r.endFrame, 750);
  assert.equal(r.frameCount, 450);
});

test('camera rig, focal rect & sheen', () => {
  const focus = focusOnRect({ x: 960, y: 540, w: 200, h: 100 }, { zoom: 1.8 });
  assert.ok(focus.innerX > 50 && focus.innerX < 60);
  assert.equal(focus.innerScale, 1.8);

  const cam = CAMERA_PRESETS.heroTilt(0.5, { sec: 12, pulse: 0.01 });
  const css = cameraToCssTransform(cam);
  assert.ok(css.includes('rotateX') && css.includes('scale'));
});

test('all 14 GPU transitions render valid warm HTML (zero foreign blue)', () => {
  assert.equal(TRANSITION_NAMES.length, 14);
  for (const name of TRANSITION_NAMES) {
    const out = renderTransition(name, '<div>A</div>', '<div>B</div>', 0.5);
    assert.ok(out.includes('A') || out.includes('B'), `transition ${name} should render content`);
    assert.ok(!/#00f|blue|cyan/i.test(out), `transition ${name} must not introduce foreign blue`);
  }
  assert.ok(circleWaveClip(0.5).startsWith('circle('));
});

test('kinetic Persian typography & asset-hydrated lockup (no base64)', () => {
  assert.equal(faNum(18), '۱۸');
  assert.equal(faNumComma(3420), '۳,۴۲۰');
  assert.equal(counterRoll(100, 1), '۱۰۰');
  assert.ok(typewriter('بوکزی', 0.5).includes('بو'));
  assert.ok(typewriterSfxTimes('سلام دنیا', 0.5, 1.5).length >= 2);
  assert.ok(triWordFinale(['بخوان.', 'بشنو.', 'مسلط شو.'], 2.5).includes('مسلط شو.'));
  const lockup = logoLockup({ mode: 'light', url: 'bookzi.ir' });
  assert.ok(lockup.includes('data-bz-asset="icon"'));
  assert.ok(!lockup.includes('data:image/'));
});

test('UI element isolator, cropper & device mockups avoid base64 churn', () => {
  const cropped = cropPlateRegion({ plate: 'library-dark', rect: { x: 100, y: 200, w: 320, h: 460 }, displayWidth: 480, label: 'کارت کتاب' });
  assert.ok(cropped.includes('data-bz-plate="library-dark"'));
  assert.ok(cropped.includes('کارت کتاب'));

  const browser = browserFrame({ plate: 'home-dark', url: 'bookzi.ir' });
  assert.ok(browser.includes('bookzi.ir'));

  const phone = phoneMockup({ plate: 'reader-dark' });
  assert.ok(phone.includes('data-bz-plate="reader-dark"'));

  const cover = bookCover3D({ asset: 'coverAtomic' });
  assert.ok(cover.includes('data-bz-asset="coverAtomic"'));

  assert.ok(floatingStack([cover, cover]).includes('rotateY'));
  assert.ok(spotlightMask({ rect: { x: 10, y: 20, w: 200, h: 80 } }).includes('box-shadow'));
  assert.ok(audioWaveBars({ count: 8 }).includes('border-radius:99px'));
  assert.ok(toastBanner('+۱ لغت', 1).includes('+۱ لغت'));
});

test('audio cue scheduler & presets', () => {
  assert.ok(SFX_TYPES.includes('page_flip') && SFX_TYPES.includes('shutter'));
  const cues = createAudioCueSheet();
  cues.typePhrase('کتاب', 1.0, 0.8);
  cues.pageFlip(3.5);
  cues.shutter(5.0);
  const sliced = cues.sorted(3.0, 6.0);
  assert.equal(sliced.length, 2);
  assert.equal(sliced[0].time, 0.5);
  assert.equal(sliced[1].type, 'shutter');

  for (const a of Object.keys(ASPECT_PRESETS)) {
    for (const q of Object.keys(QUALITY_PRESETS)) {
      const p = resolveRenderProfile(a, q);
      assert.equal(p.outputWidth % 2, 0, 'H.264 width must be even');
      assert.equal(p.outputHeight % 2, 0, 'H.264 height must be even');
    }
  }
  const p4k = resolveRenderProfile('9:16', '4k');
  assert.equal(p4k.outputWidth, 2160);
  assert.equal(p4k.outputHeight, 3840);
});
