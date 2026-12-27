"""
Reusable warm, soft SFX + ambient bed generator for Bookzi Showcase videos.
Pure Python stdlib (zero external dependencies).
"""
import json
import math
import random
import struct
import sys
import wave

SAMPLE_RATE = 48000


def clamp(v):
    return max(-1.0, min(1.0, v))


def add_tone(buf_l, buf_r, start_s, dur_s, freq_start, freq_end, amp, pan=0.0, decay=4.0, harmonics=None):
    n = int(dur_s * SAMPLE_RATE)
    s0 = int(start_s * SAMPLE_RATE)
    if s0 >= len(buf_l):
        return
    gl = amp * math.sqrt(0.5 * (1.0 - pan))
    gr = amp * math.sqrt(0.5 * (1.0 + pan))
    phase = 0.0
    for i in range(n):
        idx = s0 + i
        if idx >= len(buf_l):
            break
        t = i / n
        env = math.sin(min(1.0, t / 0.06) * math.pi * 0.5) * math.exp(-decay * t)
        f = freq_start + (freq_end - freq_start) * (t ** 0.7)
        phase += 2.0 * math.pi * f / SAMPLE_RATE
        sample = math.sin(phase)
        if harmonics:
            for mult, h_amp in harmonics:
                sample += math.sin(phase * mult) * h_amp
        val = sample * env
        buf_l[idx] += val * gl
        buf_r[idx] += val * gr


def add_soft_click(buf_l, buf_r, start_s, pitch_factor=1.0, amp=0.22):
    # Warm tactile wood/glass tap (pitch-varied every click so it never feels repetitive)
    f0 = 620.0 * pitch_factor
    add_tone(buf_l, buf_r, start_s, 0.055, f0, f0 * 0.42, amp, pan=random.uniform(-0.08, 0.08), decay=7.5)
    add_tone(buf_l, buf_r, start_s + 0.004, 0.025, 1450.0 * pitch_factor, 900.0 * pitch_factor, amp * 0.28, decay=11.0)


def add_soft_whoosh(buf_l, buf_r, start_s, dur_s=0.45, amp=0.065):
    # Filtered noise swoosh (warm, airy, never harsh)
    n = int(dur_s * SAMPLE_RATE)
    s0 = int(start_s * SAMPLE_RATE)
    lp1 = 0.0
    lp2 = 0.0
    for i in range(n):
        idx = s0 + i
        if idx >= len(buf_l):
            break
        t = i / n
        env = math.sin(t * math.pi) ** 1.6
        # Gentle lowpass cutoff sweep
        alpha = 0.03 + 0.14 * math.sin(t * math.pi)
        noise = random.uniform(-1.0, 1.0)
        lp1 += alpha * (noise - lp1)
        lp2 += alpha * 0.7 * (lp1 - lp2)
        pan = -0.25 + 0.5 * t
        val = lp2 * env * amp * 3.0
        buf_l[idx] += val * (1.0 - max(0.0, pan))
        buf_r[idx] += val * (1.0 + min(0.0, pan))


def add_theme_chime(buf_l, buf_r, start_s, amp=0.09):
    # Subtle warm bronze chord shimmer for Light -> Dark switch
    add_tone(buf_l, buf_r, start_s, 0.7, 392.0, 392.0, amp * 0.8, pan=-0.2, decay=3.2)
    add_tone(buf_l, buf_r, start_s + 0.04, 0.75, 493.88, 493.88, amp * 0.65, pan=0.15, decay=3.0)
    add_tone(buf_l, buf_r, start_s + 0.08, 0.85, 587.33, 587.33, amp * 0.5, pan=0.0, decay=2.8)


def add_warm_bed(buf_l, buf_r, total_s, amp=0.028):
    # Ultra-soft warm editorial ambient pad (Fmaj7 - Cmaj7 slow breathe)
    n = int(total_s * SAMPLE_RATE)
    freqs_a = [174.61, 220.0, 261.63, 329.63]  # Fmaj7
    freqs_b = [130.81, 196.0, 246.94, 329.63]  # Cmaj7
    phases_a = [0.0] * len(freqs_a)
    phases_b = [0.0] * len(freqs_b)
    for i in range(n):
        t = i / SAMPLE_RATE
        # Smooth fade in/out
        env = 1.0
        if t < 1.5:
            env = t / 1.5
        elif t > total_s - 1.8:
            env = max(0.0, (total_s - t) / 1.8)
        # Slow crossfade between warm chords
        mix = 0.5 + 0.5 * math.sin(2.0 * math.pi * t / 12.0 - math.pi / 2.0)
        breathe = 0.85 + 0.15 * math.sin(2.0 * math.pi * t / 5.5)
        sa = 0.0
        sb = 0.0
        for k, f in enumerate(freqs_a):
            phases_a[k] += 2.0 * math.pi * f / SAMPLE_RATE
            sa += math.sin(phases_a[k]) * (0.35 if k == 0 else 0.22)
        for k, f in enumerate(freqs_b):
            phases_b[k] += 2.0 * math.pi * f / SAMPLE_RATE
            sb += math.sin(phases_b[k]) * (0.35 if k == 0 else 0.22)
        val = ((1.0 - mix) * sa + mix * sb) * amp * env * breathe
        buf_l[i] += val * 0.96
        buf_r[i] += val * 1.04


def main():
    events_path = sys.argv[1]
    out_wav = sys.argv[2]
    with open(events_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    total_s = float(data["duration"]) + 0.1
    n = int(total_s * SAMPLE_RATE)
    buf_l = [0.0] * n
    buf_r = [0.0] * n

    random.seed(42)
    add_warm_bed(buf_l, buf_r, total_s, amp=0.028)

    click_idx = 0
    for ev in data.get("events", []):
        kind = ev.get("type")
        t = float(ev.get("time", 0.0))
        if kind == "click":
            # Gently vary pitch on every click (never repetitive!)
            pitch_cycle = [0.92, 1.06, 0.98, 1.12, 0.95, 1.03]
            pf = pitch_cycle[click_idx % len(pitch_cycle)] + random.uniform(-0.02, 0.02)
            click_idx += 1
            add_soft_click(buf_l, buf_r, t, pitch_factor=pf, amp=0.22)
        elif kind == "whoosh":
            add_soft_whoosh(buf_l, buf_r, t, dur_s=float(ev.get("dur", 0.45)), amp=0.065)
        elif kind == "theme":
            add_theme_chime(buf_l, buf_r, t, amp=0.085)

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


if __name__ == "__main__":
    main()
