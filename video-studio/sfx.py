"""
Bookzi Video Studio — Sound Design & Mastering Engine (v3.0)
Pure Python stdlib (zero pip dependencies). 48kHz / 16-bit Stereo.

Features:
  • 15 organic SFX: click, click_soft, type, pop, pop_low, success, theme, ai,
    whoosh, whoosh_deep, riser, impact, page_flip, shutter, heartbeat.
  • 5 audio moods: trailer (120 BPM), ambient (soft pad/piano), kinetic (128 BPM),
    minimal (SFX only), none (silent).
  • Subtle dynamic ducking of the music bed underneath key SFX / typing bursts.
  • Two-tap stereo early room reflections, warm analog soft-knee saturation,
    and transparent -1.0 dBFS peak normalization.
  • Optional --stems flag exporting separate music.wav, sfx.wav, and master.wav
    for final polish in Premiere / DaVinci Resolve / CapCut!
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


def add_filtered_noise(buf_l, buf_r, start_s, dur_s, alpha_start, alpha_end, amp, pan_start=0.0, pan_end=0.0, shape='bell', highpass=False):
    n = int(dur_s * SAMPLE_RATE)
    s0 = int(start_s * SAMPLE_RATE)
    if n <= 0:
        return
    lp1 = 0.0
    lp2 = 0.0
    for i in range(n):
        idx = s0 + i
        if idx < 0 or idx >= len(buf_l):
            continue
        t = i / n
        if shape == 'reverse':
            env = (t ** 2.1) * math.sin(min(1.0, (1.0 - t) / 0.1) * math.pi * 0.5)
        elif shape == 'decay':
            env = math.exp(-6.5 * t)
        else:
            env = math.sin(t * math.pi) ** 1.45
        alpha = alpha_start + (alpha_end - alpha_start) * t
        noise = random.uniform(-1.0, 1.0)
        lp1 += alpha * (noise - lp1)
        lp2 += alpha * 0.72 * (lp1 - lp2)
        raw = (noise - lp1) if highpass else lp2
        gl, gr = pan_gains(pan_start + (pan_end - pan_start) * t)
        val = raw * env * amp
        buf_l[idx] += val * gl
        buf_r[idx] += val * gr


# ---------- 15 ORGANIC BOOKZI SFX ----------

def add_soft_click(buf_l, buf_r, start_s, pitch=1.0, amp=0.22):
    pan = random.uniform(-0.14, 0.14)
    f0 = 580.0 * pitch
    add_tone(buf_l, buf_r, start_s, 0.055, f0, f0 * 0.38, amp, pan=pan, attack=0.04, decay=7.8)
    add_tone(buf_l, buf_r, start_s + 0.002, 0.022, 1380.0 * pitch, 780.0 * pitch, amp * 0.25, pan=pan, attack=0.06, decay=11.0)


def add_delicate_click(buf_l, buf_r, start_s, pitch=1.0, amp=0.14):
    pan = random.uniform(-0.18, 0.18)
    add_tone(buf_l, buf_r, start_s, 0.032, 760.0 * pitch, 440.0 * pitch, amp, pan=pan, attack=0.05, decay=9.5)


def add_soft_type(buf_l, buf_r, start_s, pitch=1.0, amp=0.14):
    pan = random.uniform(-0.22, 0.22)
    f0 = random.uniform(340.0, 440.0) * pitch
    add_tone(buf_l, buf_r, start_s, 0.028, f0, f0 * 0.45, amp, pan=pan, attack=0.08, decay=10.5)
    add_filtered_noise(buf_l, buf_r, start_s, 0.012, 0.22, 0.16, amp * 0.45, pan_start=pan, pan_end=pan, shape='bell')


def add_pop(buf_l, buf_r, start_s, pitch=1.0, amp=0.22):
    f0 = 330.0 * pitch
    add_tone(buf_l, buf_r, start_s, 0.09, f0, f0 * 2.15, amp, pan=random.uniform(-0.1, 0.1), attack=0.05, decay=5.8)


def add_pop_low(buf_l, buf_r, start_s, amp=0.22):
    add_tone(buf_l, buf_r, start_s, 0.12, 185.0, 320.0, amp, pan=0.0, attack=0.04, decay=5.2)


def add_success_ding(buf_l, buf_r, start_s, pitch=1.0, amp=0.18):
    notes = [523.25 * pitch, 659.25 * pitch, 783.99 * pitch]
    for k, freq in enumerate(notes):
        add_tone(
            buf_l, buf_r,
            start_s + k * 0.042, 0.48,
            freq, freq, amp * (0.95 - k * 0.14),
            pan=-0.16 + k * 0.16, attack=0.015, decay=4.4,
            harmonics=[(2.0, 0.18), (3.0, 0.06)],
        )


def add_theme_chime(buf_l, buf_r, start_s, amp=0.15):
    chord = [293.66, 440.0, 554.37, 659.25]  # Dmaj7 warm bronze shimmer
    for k, freq in enumerate(chord):
        add_tone(
            buf_l, buf_r,
            start_s + k * 0.045, 1.25,
            freq, freq * 1.003, amp * (0.72 - k * 0.1),
            pan=-0.35 + k * 0.23, attack=0.07, decay=2.4,
            harmonics=[(2.0, 0.12)],
        )


def add_ai_shimmer(buf_l, buf_r, start_s, dur_s=1.4, amp=0.075):
    steps = max(4, int(dur_s / 0.14))
    scale = [440.0, 523.25, 587.33, 659.25, 783.99]
    for k in range(steps):
        freq = scale[k % len(scale)]
        add_tone(
            buf_l, buf_r,
            start_s + k * 0.14, 0.28,
            freq, freq, amp * (0.65 + 0.35 * math.sin(k * 1.1)),
            pan=math.sin(k * 0.8) * 0.35, attack=0.08, decay=4.8,
        )


def add_soft_whoosh(buf_l, buf_r, start_s, dur_s=0.48, amp=0.11, reverse=False):
    add_filtered_noise(
        buf_l, buf_r, start_s, dur_s,
        0.028 if reverse else 0.04,
        0.22 if reverse else 0.16,
        amp * 3.1,
        pan_start=0.42 if reverse else -0.42,
        pan_end=-0.42 if reverse else 0.42,
        shape='reverse' if reverse else 'bell',
    )


def add_whoosh_deep(buf_l, buf_r, start_s, dur_s=0.68, amp=0.16):
    add_filtered_noise(buf_l, buf_r, start_s, dur_s, 0.02, 0.11, amp * 3.2, pan_start=-0.38, pan_end=0.38, shape='bell')
    add_tone(buf_l, buf_r, start_s + dur_s * 0.2, dur_s * 0.7, 92.0, 44.0, amp * 0.9, pan=0.0, attack=0.08, decay=3.6)


def add_riser(buf_l, buf_r, start_s, dur_s=1.45, amp=0.15):
    add_filtered_noise(buf_l, buf_r, start_s, dur_s, 0.015, 0.28, amp * 2.8, pan_start=-0.25, pan_end=0.25, shape='reverse')
    add_tone(buf_l, buf_r, start_s, dur_s, 110.0, 293.66, amp * 0.45, pan=0.0, attack=0.75, decay=0.8, harmonics=[(2.0, 0.22)])


def add_impact(buf_l, buf_r, start_s, amp=0.30):
    add_tone(buf_l, buf_r, start_s, 0.65, 130.0, 38.0, amp, pan=0.0, attack=0.012, decay=4.6)
    add_filtered_noise(buf_l, buf_r, start_s, 0.28, 0.18, 0.04, amp * 1.15, pan_start=-0.1, pan_end=0.1, shape='decay')


def add_page_flip(buf_l, buf_r, start_s, amp=0.16):
    # Organic warm paper rustle — Bookzi signature sound!
    add_filtered_noise(buf_l, buf_r, start_s, 0.14, 0.16, 0.34, amp * 1.5, pan_start=-0.28, pan_end=0.22, shape='bell', highpass=True)
    add_filtered_noise(buf_l, buf_r, start_s + 0.06, 0.18, 0.08, 0.18, amp * 1.9, pan_start=-0.18, pan_end=0.28, shape='bell')


def add_shutter(buf_l, buf_r, start_s, amp=0.18):
    # Crisp camera snapshot click for Quote Studio card export
    add_tone(buf_l, buf_r, start_s, 0.025, 1850.0, 620.0, amp * 0.55, pan=0.0, attack=0.05, decay=12.0)
    add_filtered_noise(buf_l, buf_r, start_s, 0.032, 0.35, 0.22, amp * 1.4, shape='decay', highpass=True)
    add_tone(buf_l, buf_r, start_s + 0.042, 0.022, 1280.0, 480.0, amp * 0.35, pan=0.0, attack=0.05, decay=12.0)


def add_heartbeat(buf_l, buf_r, start_s, amp=0.22):
    add_tone(buf_l, buf_r, start_s, 0.18, 92.0, 46.0, amp, attack=0.04, decay=7.5)
    add_tone(buf_l, buf_r, start_s + 0.22, 0.16, 82.0, 42.0, amp * 0.72, attack=0.04, decay=8.2)


# ---------- RHYTHM & SCORE GENERATORS ----------

def add_kick(buf_l, buf_r, start_s, amp=0.22):
    add_tone(buf_l, buf_r, start_s, 0.24, 145.0, 46.0, amp, pan=0.0, attack=0.015, decay=6.4)
    add_tone(buf_l, buf_r, start_s, 0.035, 320.0, 90.0, amp * 0.28, pan=0.0, attack=0.02, decay=12.0)


def add_soft_hat(buf_l, buf_r, start_s, dur_s=0.045, amp=0.045, pan=0.18):
    add_filtered_noise(buf_l, buf_r, start_s, dur_s, 0.35, 0.35, amp, pan_start=pan, pan_end=pan, shape='decay', highpass=True)


def add_clap_snap(buf_l, buf_r, start_s, amp=0.065):
    add_tone(buf_l, buf_r, start_s, 0.055, 880.0, 420.0, amp * 0.65, pan=0.06, attack=0.02, decay=9.5)
    add_soft_hat(buf_l, buf_r, start_s, dur_s=0.075, amp=amp * 0.85, pan=-0.05)


def add_felt_piano_chord(buf_l, buf_r, start_s, dur_s, freqs, amp=0.062):
    for k, f in enumerate(freqs):
        pan = -0.30 + (0.60 * k / max(1, len(freqs) - 1))
        add_tone(
            buf_l, buf_r,
            start_s + k * 0.018, dur_s,
            f, f * 0.999, amp * (0.9 if k == 0 else 0.72),
            pan=pan, attack=0.035, decay=2.2,
            harmonics=[(2.0, 0.14), (3.0, 0.04)],
        )


def add_editorial_music_bed(buf_l, buf_r, total_s, beat_drop_s=10.0, bpm=120.0, energy='trailer'):
    if energy in ('minimal', 'none'):
        return

    if energy == 'kinetic':
        bpm = max(bpm, 126.0)

    beat_s = 60.0 / bpm
    bar_s = beat_s * 4.0

    chords = [
        ([174.61, 220.00, 261.63, 329.63], 87.31),   # Fmaj7
        ([146.83, 174.61, 220.00, 261.63], 73.42),   # Dm7
        ([116.54, 174.61, 220.00, 293.66], 58.27),   # Bbmaj7
        ([130.81, 196.00, 246.94, 293.66], 65.41),   # Cmaj9
    ]

    if beat_drop_s > 0.5:
        n_intro = min(len(buf_l), int((beat_drop_s + 0.8) * SAMPLE_RATE))
        pad_freqs = [174.61, 261.63, 329.63, 440.00]
        phases = [0.0] * len(pad_freqs)
        for i in range(n_intro):
            t = i / SAMPLE_RATE
            fade_in = min(1.0, t / 1.4)
            fade_out = 1.0 if t < beat_drop_s - 0.6 else max(0.0, (beat_drop_s + 0.8 - t) / 1.4)
            breathe = 0.82 + 0.18 * math.sin(TWO_PI * t / 4.0)
            s = sum(math.sin(phases[k]) * (0.34 if k == 0 else 0.22) for k in range(len(pad_freqs)))
            for k, f in enumerate(pad_freqs):
                phases[k] += f * TWO_PI / SAMPLE_RATE
            val = s * 0.044 * fade_in * fade_out * breathe
            buf_l[i] += val * 0.96
            buf_r[i] += val * 1.04
        add_riser(buf_l, buf_r, max(0.0, beat_drop_s - 1.45), dur_s=1.45, amp=0.14)

    outro_start = max(beat_drop_s + 2.0, total_s - 4.2)
    if energy == 'ambient':
        t = beat_drop_s
        c_idx = 0
        while t < total_s - 1.0:
            freqs, bass = chords[c_idx % len(chords)]
            add_felt_piano_chord(buf_l, buf_r, t, bar_s * 1.15, freqs, amp=0.052)
            add_tone(buf_l, buf_r, t, bar_s * 0.9, bass, bass, 0.075, attack=0.06, decay=1.8)
            t += bar_s
            c_idx += 1
        return

    add_impact(buf_l, buf_r, beat_drop_s, amp=0.28)

    t = beat_drop_s
    bar_idx = 0
    while t < outro_start:
        freqs, bass = chords[bar_idx % len(chords)]
        add_felt_piano_chord(buf_l, buf_r, t, bar_s * 0.92, freqs, amp=0.058)
        add_felt_piano_chord(buf_l, buf_r, t + beat_s * 2.5, beat_s * 1.2, freqs[1:], amp=0.032)

        add_tone(buf_l, buf_r, t, beat_s * 1.7, bass, bass, 0.095, attack=0.03, decay=2.4)
        add_tone(buf_l, buf_r, t + beat_s * 2.0, beat_s * 1.5, bass, bass, 0.078, attack=0.03, decay=2.6)

        for b in range(4):
            bt = t + b * beat_s
            if bt >= outro_start:
                break
            is_climax = energy == 'kinetic' or (62.0 <= bt <= 80.5)
            if b in (0, 2) or (is_climax and b in (1, 3)):
                add_kick(buf_l, buf_r, bt, amp=0.22 if b == 0 else 0.18)
            if b in (1, 3):
                add_clap_snap(buf_l, buf_r, bt, amp=0.068 if is_climax else 0.055)
            add_soft_hat(buf_l, buf_r, bt, dur_s=0.038, amp=0.034, pan=-0.18)
            add_soft_hat(buf_l, buf_r, bt + beat_s * 0.52, dur_s=0.055, amp=0.044 if is_climax else 0.032, pan=0.22)

        t += bar_s
        bar_idx += 1

    add_felt_piano_chord(buf_l, buf_r, outro_start, max(3.5, total_s - outro_start), [174.61, 220.0, 261.63, 329.63, 523.25], amp=0.075)
    add_tone(buf_l, buf_r, outro_start, 3.6, 87.31, 87.31, 0.095, attack=0.04, decay=1.4)
    add_kick(buf_l, buf_r, outro_start, amp=0.22)


def apply_sidechain_duck(music_l, music_r, sfx_l, sfx_r, amount=0.24):
    """Gentle mastering duck so SFX/typing cuts cleanly through music without pumping."""
    n = len(music_l)
    env = 0.0
    release = 0.00018
    for i in range(n):
        lvl = max(abs(sfx_l[i]), abs(sfx_r[i]))
        if lvl > env:
            env = env * 0.92 + lvl * 0.08
        else:
            env = max(0.0, env - release)
        gain = max(1.0 - amount, 1.0 - env * amount * 2.2)
        music_l[i] *= gain
        music_r[i] *= gain


def apply_master_bus(buf_l, buf_r, target_peak=0.89):
    n = len(buf_l)
    d1 = int(0.073 * SAMPLE_RATE)
    d2 = int(0.119 * SAMPLE_RATE)
    rev_l = [0.0] * n
    rev_r = [0.0] * n
    for i in range(d2, n):
        rev_l[i] = 0.075 * buf_r[i - d1] + 0.048 * buf_l[i - d2]
        rev_r[i] = 0.075 * buf_l[i - d1] + 0.048 * buf_r[i - d2]

    peak = 0.0001
    for i in range(n):
        lv = soft_clip(buf_l[i] + rev_l[i], drive=1.16)
        rv = soft_clip(buf_r[i] + rev_r[i], drive=1.16)
        buf_l[i] = lv
        buf_r[i] = rv
        a = max(abs(lv), abs(rv))
        if a > peak:
            peak = a

    gain = min(2.2, target_peak / peak)
    for i in range(n):
        buf_l[i] *= gain
        buf_r[i] *= gain


def write_wav(out_path, buf_l, buf_r):
    n = len(buf_l)
    with wave.open(out_path, "w") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        frames = bytearray()
        for i in range(n):
            lv = int(clamp(buf_l[i]) * 32767.0)
            rv = int(clamp(buf_r[i]) * 32767.0)
            frames += struct.pack("<hh", lv, rv)
        wf.writeframes(frames)


def main():
    events_path = sys.argv[1]
    out_wav = sys.argv[2]
    export_stems = "--stems" in sys.argv[3:]

    with open(events_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    total_s = float(data["duration"]) + 0.15
    beat_drop_s = float(data.get("beatDropSec", 10.0))
    bpm = float(data.get("bpm", 120.0))
    energy = data.get("energy", "trailer")
    skip_music = bool(data.get("skipMusic", False))

    n = int(total_s * SAMPLE_RATE)
    mus_l = [0.0] * n
    mus_r = [0.0] * n
    sfx_l = [0.0] * n
    sfx_r = [0.0] * n

    random.seed(2026)

    if not skip_music and energy not in ('minimal', 'none'):
        add_editorial_music_bed(mus_l, mus_r, total_s, beat_drop_s=beat_drop_s, bpm=bpm, energy=energy)

    click_idx = 0
    pitch_cycle = [0.91, 1.05, 0.97, 1.11, 0.94, 1.03, 1.08, 0.95]

    for ev in data.get("events", []):
        kind = ev.get("type")
        t = float(ev.get("time", 0.0))
        if kind == "click":
            pf = float(ev.get("pitch", pitch_cycle[click_idx % len(pitch_cycle)] + random.uniform(-0.02, 0.02)))
            click_idx += 1
            add_soft_click(sfx_l, sfx_r, t, pitch=pf, amp=float(ev.get("amp", 0.24)))
        elif kind == "click_soft":
            pf = pitch_cycle[click_idx % len(pitch_cycle)]
            click_idx += 1
            add_delicate_click(sfx_l, sfx_r, t, pitch=pf, amp=float(ev.get("amp", 0.14)))
        elif kind == "type":
            pf = pitch_cycle[click_idx % len(pitch_cycle)] * random.uniform(0.96, 1.05)
            click_idx += 1
            add_soft_type(sfx_l, sfx_r, t, pitch=pf, amp=float(ev.get("amp", 0.14)))
        elif kind == "pop":
            pf = float(ev.get("pitch", 0.94 + ((click_idx * 17) % 18) / 100.0))
            click_idx += 1
            add_pop(sfx_l, sfx_r, t, pitch=pf, amp=float(ev.get("amp", 0.22)))
        elif kind == "pop_low":
            add_pop_low(sfx_l, sfx_r, t, amp=float(ev.get("amp", 0.22)))
        elif kind == "success":
            add_success_ding(sfx_l, sfx_r, t, pitch=float(ev.get("pitch", 1.0)), amp=float(ev.get("amp", 0.18)))
        elif kind == "whoosh":
            add_soft_whoosh(sfx_l, sfx_r, t, dur_s=float(ev.get("dur", 0.48)), amp=float(ev.get("amp", 0.11)), reverse=bool(ev.get("reverse", False)))
        elif kind == "whoosh_deep":
            add_whoosh_deep(sfx_l, sfx_r, t, dur_s=float(ev.get("dur", 0.68)), amp=float(ev.get("amp", 0.16)))
        elif kind == "riser":
            add_riser(sfx_l, sfx_r, t, dur_s=float(ev.get("dur", 1.45)), amp=float(ev.get("amp", 0.15)))
        elif kind == "impact":
            add_impact(sfx_l, sfx_r, t, amp=float(ev.get("amp", 0.30)))
        elif kind == "theme":
            add_theme_chime(sfx_l, sfx_r, t, amp=float(ev.get("amp", 0.15)))
        elif kind == "ai":
            add_ai_shimmer(sfx_l, sfx_r, t, dur_s=float(ev.get("dur", 1.4)), amp=float(ev.get("amp", 0.075)))
        elif kind == "page_flip":
            add_page_flip(sfx_l, sfx_r, t, amp=float(ev.get("amp", 0.16)))
        elif kind == "shutter":
            add_shutter(sfx_l, sfx_r, t, amp=float(ev.get("amp", 0.18)))
        elif kind == "heartbeat":
            add_heartbeat(sfx_l, sfx_r, t, amp=float(ev.get("amp", 0.22)))

    if not skip_music and energy not in ('minimal', 'none'):
        apply_sidechain_duck(mus_l, mus_r, sfx_l, sfx_r, amount=0.22)

    buf_l = [mus_l[i] + sfx_l[i] for i in range(n)]
    buf_r = [mus_r[i] + sfx_r[i] for i in range(n)]
    apply_master_bus(buf_l, buf_r)
    write_wav(out_wav, buf_l, buf_r)

    if export_stems:
        base, _ = os.path.splitext(out_wav)
        write_wav(base + ".music.wav", mus_l, mus_r)
        write_wav(base + ".sfx.wav", sfx_l, sfx_r)
        print(f"Exported stems: {base}.music.wav & {base}.sfx.wav")

    print(f"Mastered audio ready: {out_wav} ({total_s:.2f}s @ 48kHz stereo, mood={energy})")


if __name__ == "__main__":
    main()
