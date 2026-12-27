"""
Bookzi Video Studio — Sound Design & Mastering Engine (v2.0)
Pure Python stdlib (zero external packages). 48kHz / 16-bit Stereo.

Hybrid reference formula:
  • Act 1 (0–10s, Addx Studio): warm paper room tone + pitch/pan-varied soft-thock
    keystrokes + airy filtered whooshes.
  • Act 2–6 (10s+, LangEase 120 BPM): musical warm sub-kick, soft brushed hi-hat
    groove, muted Rhodes/felt-piano Fmaj7→Dm7→Bbmaj7→C7 chords, tasteful bassline,
    clean riser into the 10.0s beat drop, and final warm resolve chord.
  • Organic SFX: pitch-shifted wood/bubble click, soft-type, airy whoosh, warm pop,
    bronze theme chime, ascending marimba success ding, subtle AI stream shimmer.
  • Master Bus: subtle stereo room reflections, soft-knee warmth saturation, and
    transparent peak limiting (-0.8 dBFS) for polished trailer loudness.
"""
import json
import math
import os
import random
import struct
import sys
import wave

SAMPLE_RATE = 48000
TWO_PI = 2.0 * math.pi


def clamp(v):
    return -1.0 if v < -1.0 else (1.0 if v > 1.0 else v)


def soft_clip(x, drive=1.18):
    # Gentle analog tape-style soft knee saturation
    y = x * drive
    return math.tanh(y) / math.tanh(drive)


def pan_gains(pan):
    pan = max(-1.0, min(1.0, pan))
    angle = (pan + 1.0) * math.pi * 0.25
    return math.cos(angle), math.sin(angle)


def add_tone(buf_l, buf_r, start_s, dur_s, f0, f1, amp, pan=0.0, attack=0.03, decay=4.0, harmonics=None):
    n = int(dur_s * SAMPLE_RATE)
    s0 = int(start_s * SAMPLE_RATE)
    if n <= 0 or s0 >= len(buf_l) or s0 + n < 0:
        return
    gl, gr = pan_gains(pan)
    gl *= amp
    gr *= amp
    phase = 0.0
    i_start = max(0, -s0)
    i_end = min(n, len(buf_l) - s0)
    inv_n = 1.0 / n
    inv_sr = TWO_PI / SAMPLE_RATE
    for i in range(i_start, i_end):
        t = i * inv_n
        att = 1.0 if t >= attack else math.sin((t / max(0.001, attack)) * math.pi * 0.5)
        env = att * math.exp(-decay * t)
        f = f0 + (f1 - f0) * (t ** 0.72)
        phase += f * inv_sr
        s = math.sin(phase)
        if harmonics:
            for mult, h_amp in harmonics:
                s += math.sin(phase * mult) * h_amp
        val = s * env
        idx = s0 + i
        buf_l[idx] += val * gl
        buf_r[idx] += val * gr


def add_soft_click(buf_l, buf_r, start_s, pitch=1.0, amp=0.22):
    # Warm wooden / bubble-pop thock (Addx Studio tactile signature)
    pan = random.uniform(-0.14, 0.14)
    f0 = 580.0 * pitch
    add_tone(buf_l, buf_r, start_s, 0.055, f0, f0 * 0.38, amp, pan=pan, attack=0.04, decay=7.8)
    add_tone(buf_l, buf_r, start_s + 0.002, 0.022, 1380.0 * pitch, 780.0 * pitch, amp * 0.25, pan=pan, attack=0.06, decay=11.0)


def add_soft_type(buf_l, buf_r, start_s, pitch=1.0, amp=0.14):
    # Gentle mechanical-felt keystroke (subtle, warm, never harsh or repetitive!)
    pan = random.uniform(-0.22, 0.22)
    f0 = random.uniform(340.0, 440.0) * pitch
    add_tone(buf_l, buf_r, start_s, 0.028, f0, f0 * 0.45, amp, pan=pan, attack=0.08, decay=10.5)
    # Tiny soft air burst
    n = int(0.012 * SAMPLE_RATE)
    s0 = int(start_s * SAMPLE_RATE)
    gl, gr = pan_gains(pan)
    lp = 0.0
    for i in range(n):
        idx = s0 + i
        if 0 <= idx < len(buf_l):
            t = i / n
            noise = random.uniform(-1.0, 1.0)
            lp += 0.22 * (noise - lp)
            val = lp * math.sin(t * math.pi) * amp * 0.45
            buf_l[idx] += val * gl
            buf_r[idx] += val * gr


def add_pop(buf_l, buf_r, start_s, pitch=1.0, amp=0.22):
    # Soft upward bubble pop (word save / card select)
    f0 = 330.0 * pitch
    add_tone(buf_l, buf_r, start_s, 0.09, f0, f0 * 2.15, amp, pan=random.uniform(-0.1, 0.1), attack=0.05, decay=5.8)


def add_success_ding(buf_l, buf_r, start_s, pitch=1.0, amp=0.18):
    # Warm ascending marimba/bell harmonic (vocab game match!)
    notes = [523.25 * pitch, 659.25 * pitch, 783.99 * pitch]
    for k, freq in enumerate(notes):
        add_tone(
            buf_l, buf_r,
            start_s + k * 0.042,
            0.46,
            freq, freq,
            amp * (0.95 - k * 0.14),
            pan=-0.16 + k * 0.16,
            attack=0.015,
            decay=4.4,
            harmonics=[(2.0, 0.18), (3.0, 0.06)],
        )


def add_theme_chime(buf_l, buf_r, start_s, amp=0.14):
    # Warm bronze swell shimmer for Light -> Dark transformation
    chord = [293.66, 440.0, 554.37, 659.25]  # Dmaj7 warm shimmer
    for k, freq in enumerate(chord):
        add_tone(
            buf_l, buf_r,
            start_s + k * 0.045,
            1.15,
            freq, freq * 1.003,
            amp * (0.72 - k * 0.1),
            pan=-0.35 + k * 0.23,
            attack=0.07,
            decay=2.5,
            harmonics=[(2.0, 0.12)],
        )


def add_ai_shimmer(buf_l, buf_r, start_s, dur_s=1.2, amp=0.075):
    # Soft flowing pulse while AI streams Persian answer
    steps = max(4, int(dur_s / 0.14))
    scale = [440.0, 523.25, 587.33, 659.25, 783.99]
    for k in range(steps):
        freq = scale[k % len(scale)]
        add_tone(
            buf_l, buf_r,
            start_s + k * 0.14,
            0.28,
            freq, freq,
            amp * (0.65 + 0.35 * math.sin(k * 1.1)),
            pan=math.sin(k * 0.8) * 0.35,
            attack=0.08,
            decay=4.8,
        )


def add_soft_whoosh(buf_l, buf_r, start_s, dur_s=0.48, amp=0.10, reverse=False):
    # Airy lowpass-swept stereo transition whoosh
    n = int(dur_s * SAMPLE_RATE)
    s0 = int(start_s * SAMPLE_RATE)
    lp1 = 0.0
    lp2 = 0.0
    for i in range(n):
        idx = s0 + i
        if idx < 0 or idx >= len(buf_l):
            continue
        t = i / n
        env_t = (t ** 1.9) * math.sin(min(1.0, (1.0 - t) / 0.12) * math.pi * 0.5) if reverse else (math.sin(t * math.pi) ** 1.45)
        alpha = 0.025 + 0.16 * (t if reverse else math.sin(t * math.pi))
        noise = random.uniform(-1.0, 1.0)
        lp1 += alpha * (noise - lp1)
        lp2 += alpha * 0.72 * (lp1 - lp2)
        pan = (-0.42 + 0.84 * t) * (-1.0 if reverse else 1.0)
        gl, gr = pan_gains(pan)
        val = lp2 * env_t * amp * 3.2
        buf_l[idx] += val * gl
        buf_r[idx] += val * gr


def add_kick(buf_l, buf_r, start_s, amp=0.22):
    # Warm modern punchy sub-kick (tight & clean, zero mud)
    add_tone(buf_l, buf_r, start_s, 0.24, 145.0, 46.0, amp, pan=0.0, attack=0.015, decay=6.4)
    add_tone(buf_l, buf_r, start_s, 0.035, 320.0, 90.0, amp * 0.28, pan=0.0, attack=0.02, decay=12.0)


def add_soft_hat(buf_l, buf_r, start_s, dur_s=0.045, amp=0.045, pan=0.18):
    # Brushed soft high-hat tick (high-passed noise via subtraction)
    n = int(dur_s * SAMPLE_RATE)
    s0 = int(start_s * SAMPLE_RATE)
    gl, gr = pan_gains(pan)
    lp = 0.0
    for i in range(n):
        idx = s0 + i
        if 0 <= idx < len(buf_l):
            t = i / n
            noise = random.uniform(-1.0, 1.0)
            lp += 0.35 * (noise - lp)
            hp = noise - lp
            env = math.exp(-7.5 * t)
            val = hp * env * amp
            buf_l[idx] += val * gl
            buf_r[idx] += val * gr


def add_clap_snap(buf_l, buf_r, start_s, amp=0.065):
    # Ultra-soft organic finger snap / woodblock rim on beats 2 & 4
    add_tone(buf_l, buf_r, start_s, 0.055, 880.0, 420.0, amp * 0.65, pan=0.06, attack=0.02, decay=9.5)
    add_soft_hat(buf_l, buf_r, start_s, dur_s=0.075, amp=amp * 0.85, pan=-0.05)


def add_felt_piano_chord(buf_l, buf_r, start_s, dur_s, freqs, amp=0.062):
    # Soft warm felt-piano / Rhodes voicing with slight human strum offset
    for k, f in enumerate(freqs):
        pan = -0.30 + (0.60 * k / max(1, len(freqs) - 1))
        add_tone(
            buf_l, buf_r,
            start_s + k * 0.018,
            dur_s,
            f, f * 0.999,
            amp * (0.9 if k == 0 else 0.72),
            pan=pan,
            attack=0.035,
            decay=2.2,
            harmonics=[(2.0, 0.14), (3.0, 0.04)],
        )


def add_editorial_music_bed(buf_l, buf_r, total_s, beat_drop_s=10.0, bpm=120.0, energy='trailer'):
    """
    Cohesive studio music score:
      - Before beat_drop_s: Addx warm ambient paper pad + soft riser
      - From beat_drop_s to outro: LangEase-energy 120 BPM warm groove
    """
    beat_s = 60.0 / bpm
    bar_s = beat_s * 4.0

    # Warm Fmaj7 → Dm7 → Bbmaj7 → C7 (classic warm luxury editorial progression)
    chords = [
        ([174.61, 220.00, 261.63, 329.63], 87.31),  # Fmaj7 (F2 bass)
        ([146.83, 174.61, 220.00, 261.63], 73.42),  # Dm7   (D2 bass)
        ([116.54, 174.61, 220.00, 293.66], 58.27),  # Bbmaj7 (Bb1 bass)
        ([130.81, 196.00, 246.94, 293.66], 65.41),  # Cmaj9 (C2 bass)
    ]

    # 1) Warm intro ambient pad (0 → beat_drop_s)
    if beat_drop_s > 0.5:
        n_intro = min(len(buf_l), int((beat_drop_s + 0.8) * SAMPLE_RATE))
        pad_freqs = [174.61, 261.63, 329.63, 440.00]
        phases = [0.0] * len(pad_freqs)
        for i in range(n_intro):
            t = i / SAMPLE_RATE
            fade_in = min(1.0, t / 1.4)
            fade_out = 1.0 if t < beat_drop_s - 0.6 else max(0.0, (beat_drop_s + 0.8 - t) / 1.4)
            breathe = 0.82 + 0.18 * math.sin(TWO_PI * t / 4.0)
            s = 0.0
            for k, f in enumerate(pad_freqs):
                phases[k] += f * TWO_PI / SAMPLE_RATE
                s += math.sin(phases[k]) * (0.34 if k == 0 else 0.22)
            val = s * 0.045 * fade_in * fade_out * breathe
            buf_l[i] += val * 0.96
            buf_r[i] += val * 1.04

        # Subtle reverse-air riser leading straight into the Beat Drop!
        add_soft_whoosh(buf_l, buf_r, max(0.0, beat_drop_s - 1.45), dur_s=1.45, amp=0.14, reverse=True)

    # 2) Musical 120 BPM groove (from beat_drop_s → total_s - 4.5s)
    outro_start = max(beat_drop_s + 2.0, total_s - 4.2)
    if energy == 'ambient':
        # Softer showcase bed (no heavy kick)
        t = beat_drop_s
        c_idx = 0
        while t < total_s - 1.0:
            freqs, bass = chords[c_idx % len(chords)]
            add_felt_piano_chord(buf_l, buf_r, t, bar_s * 1.15, freqs, amp=0.052)
            add_tone(buf_l, buf_r, t, bar_s * 0.9, bass, bass, 0.075, attack=0.06, decay=1.8)
            t += bar_s
            c_idx += 1
        return

    # Full trailer beat drop impact at beat_drop_s!
    add_kick(buf_l, buf_r, beat_drop_s, amp=0.30)
    add_soft_whoosh(buf_l, buf_r, beat_drop_s, dur_s=0.65, amp=0.13)

    t = beat_drop_s
    bar_idx = 0
    while t < outro_start:
        freqs, bass = chords[bar_idx % len(chords)]
        # Felt piano chord on beat 1 & gentle syncopated stab on 3.5
        add_felt_piano_chord(buf_l, buf_r, t, bar_s * 0.92, freqs, amp=0.058)
        add_felt_piano_chord(buf_l, buf_r, t + beat_s * 2.5, beat_s * 1.2, freqs[1:], amp=0.032)

        # Warm sub-bass pulse on beats 1 & 3
        add_tone(buf_l, buf_r, t, beat_s * 1.7, bass, bass, 0.095, attack=0.03, decay=2.4)
        add_tone(buf_l, buf_r, t + beat_s * 2.0, beat_s * 1.5, bass * 1.0, bass, 0.078, attack=0.03, decay=2.6)

        # Kick / snap / brushed hats pattern
        for b in range(4):
            bt = t + b * beat_s
            if bt >= outro_start:
                break
            # Kick on 1 & 3 (and energetic 4-on-floor during Act 5 climax!)
            is_climax = (62.0 <= bt <= 80.5)
            if b in (0, 2) or (is_climax and b in (1, 3)):
                add_kick(buf_l, buf_r, bt, amp=0.22 if b == 0 else 0.18)
            # Soft rim/snap on 2 & 4
            if b in (1, 3):
                add_clap_snap(buf_l, buf_r, bt, amp=0.068 if is_climax else 0.055)
            # Eighth-note brushed hats (soft swing groove)
            add_soft_hat(buf_l, buf_r, bt, dur_s=0.038, amp=0.034, pan=-0.18)
            add_soft_hat(buf_l, buf_r, bt + beat_s * 0.52, dur_s=0.055, amp=0.044 if is_climax else 0.032, pan=0.22)

        t += bar_s
        bar_idx += 1

    # 3) Warm resolving outro chord!
    add_felt_piano_chord(buf_l, buf_r, outro_start, max(3.5, total_s - outro_start), [174.61, 220.0, 261.63, 329.63, 523.25], amp=0.075)
    add_tone(buf_l, buf_r, outro_start, 3.6, 87.31, 87.31, 0.095, attack=0.04, decay=1.4)
    add_kick(buf_l, buf_r, outro_start, amp=0.22)


def apply_master_bus(buf_l, buf_r):
    """Subtle stereo air delay/reverb + warm tape soft-knee + peak normalization (-0.8 dBFS)."""
    n = len(buf_l)
    # Two-tap lush subtle studio room reflection (73ms & 119ms cross-fed)
    d1 = int(0.073 * SAMPLE_RATE)
    d2 = int(0.119 * SAMPLE_RATE)
    rev_l = [0.0] * n
    rev_r = [0.0] * n
    for i in range(d2, n):
        rev_l[i] = 0.08 * buf_r[i - d1] + 0.05 * buf_l[i - d2]
        rev_r[i] = 0.08 * buf_l[i - d1] + 0.05 * buf_r[i - d2]

    peak = 0.0001
    for i in range(n):
        lv = soft_clip(buf_l[i] + rev_l[i], drive=1.16)
        rv = soft_clip(buf_r[i] + rev_r[i], drive=1.16)
        buf_l[i] = lv
        buf_r[i] = rv
        a = max(abs(lv), abs(rv))
        if a > peak:
            peak = a

    # Target -0.8 dBFS ceiling (0.91 linear) for punchy mastered loudness
    target = 0.91
    gain = min(2.2, target / peak)
    for i in range(n):
        buf_l[i] *= gain
        buf_r[i] *= gain


def main():
    events_path = sys.argv[1]
    out_wav = sys.argv[2]
    with open(events_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    total_s = float(data["duration"]) + 0.15
    beat_drop_s = float(data.get("beatDropSec", 10.0))
    bpm = float(data.get("bpm", 120.0))
    energy = data.get("energy", "trailer")
    skip_music = bool(data.get("skipMusic", False))

    n = int(total_s * SAMPLE_RATE)
    buf_l = [0.0] * n
    buf_r = [0.0] * n

    random.seed(2026)

    if not skip_music:
        add_editorial_music_bed(buf_l, buf_r, total_s, beat_drop_s=beat_drop_s, bpm=bpm, energy=energy)

    click_idx = 0
    pitch_cycle = [0.91, 1.05, 0.97, 1.11, 0.94, 1.03, 1.08, 0.95]

    for ev in data.get("events", []):
        kind = ev.get("type")
        t = float(ev.get("time", 0.0))
        if kind == "click":
            pf = float(ev.get("pitch", pitch_cycle[click_idx % len(pitch_cycle)] + random.uniform(-0.02, 0.02)))
            click_idx += 1
            add_soft_click(buf_l, buf_r, t, pitch=pf, amp=float(ev.get("amp", 0.24)))
        elif kind == "type":
            pf = pitch_cycle[click_idx % len(pitch_cycle)] * random.uniform(0.96, 1.05)
            click_idx += 1
            add_soft_type(buf_l, buf_r, t, pitch=pf, amp=float(ev.get("amp", 0.14)))
        elif kind == "pop":
            pf = float(ev.get("pitch", 0.94 + ((click_idx * 17) % 18) / 100.0))
            click_idx += 1
            add_pop(buf_l, buf_r, t, pitch=pf, amp=float(ev.get("amp", 0.22)))
        elif kind == "success":
            pf = float(ev.get("pitch", 1.0))
            add_success_ding(buf_l, buf_r, t, pitch=pf, amp=float(ev.get("amp", 0.18)))
        elif kind == "whoosh":
            add_soft_whoosh(buf_l, buf_r, t, dur_s=float(ev.get("dur", 0.48)), amp=float(ev.get("amp", 0.11)), reverse=bool(ev.get("reverse", False)))
        elif kind == "theme":
            add_theme_chime(buf_l, buf_r, t, amp=float(ev.get("amp", 0.15)))
        elif kind == "ai":
            add_ai_shimmer(buf_l, buf_r, t, dur_s=float(ev.get("dur", 1.4)), amp=float(ev.get("amp", 0.075)))

    apply_master_bus(buf_l, buf_r)

    with wave.open(out_wav, "w") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        frames = bytearray()
        for i in range(n):
            lv = int(clamp(buf_l[i]) * 32767.0)
            rv = int(clamp(buf_r[i]) * 32767.0)
            frames += struct.pack("<hh", lv, rv)
        wf.writeframes(frames)

    print(f"Mastered audio ready: {out_wav} ({total_s:.2f}s @ 48kHz stereo)")


if __name__ == "__main__":
    main()
