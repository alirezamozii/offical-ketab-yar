"""
Video Studio v15.0 — Cinema-Grade Organic SFX Synthesizer
Pure Python stdlib (zero external dependencies), 48kHz 16-bit stereo WAV.

Upgrades in v15.0:
- Supports both `vol` and `gain` fields cleanly.
- Adds full trailer Foley library: sparkle, chime, highlight, card_fly, bento_reveal, select_tick.
- Warm analog tanh soft-limiter with stereo imaging and non-repeating golden-ratio pitch shifts.
"""
import json
import math
import random
import struct
import sys
import wave

SAMPLE_RATE = 48000


def soft_limit(x):
    if abs(x) < 0.72:
        return x
    return math.tanh(x * 1.15) * 0.96


def pan_gains(pan):
    pan = max(-1.0, min(1.0, pan))
    return math.sqrt(0.5 * (1.0 - pan)), math.sqrt(0.5 * (1.0 + pan))


def add_damped_tone(buf_l, buf_r, start_s, dur_s, f0, f1, amp, pan=0.0, decay=6.0, attack_s=0.004, harmonics=None):
    n = int(dur_s * SAMPLE_RATE)
    s0 = int(start_s * SAMPLE_RATE)
    if s0 >= len(buf_l) or n <= 0:
        return
    gl, gr = pan_gains(pan)
    att_n = max(1, int(attack_s * SAMPLE_RATE))
    phase = 0.0
    for i in range(n):
        idx = s0 + i
        if idx >= len(buf_l):
            break
        t = i / n
        env = (min(1.0, i / att_n) ** 0.7) * math.exp(-decay * t)
        f = f0 + (f1 - f0) * (t ** 0.55)
        phase += 2.0 * math.pi * f / SAMPLE_RATE
        s = math.sin(phase)
        if harmonics:
            for mult, h_amp in harmonics:
                s += math.sin(phase * mult) * h_amp
        val = s * env * amp
        buf_l[idx] += val * gl
        buf_r[idx] += val * gr


def add_filtered_noise(buf_l, buf_r, start_s, dur_s, amp, lp_start, lp_end, hp_alpha=0.02, pan_start=0.0, pan_end=0.0, shape=1.5):
    n = int(dur_s * SAMPLE_RATE)
    s0 = int(start_s * SAMPLE_RATE)
    if s0 >= len(buf_l) or n <= 0:
        return
    lp1 = lp2 = hp_prev = hp_in_prev = 0.0
    b0 = b1 = b2 = 0.0
    for i in range(n):
        idx = s0 + i
        if idx >= len(buf_l):
            break
        t = i / n
        env = math.sin(t * math.pi) ** shape
        white = random.uniform(-1.0, 1.0)
        b0 = 0.997 * b0 + white * 0.029
        b1 = 0.985 * b1 + white * 0.032
        b2 = 0.950 * b2 + white * 0.048
        pink = (b0 + b1 + b2 + white * 0.09) * 1.8

        alpha = lp_start + (lp_end - lp_start) * math.sin(t * math.pi)
        lp1 += alpha * (pink - lp1)
        lp2 += alpha * 0.85 * (lp1 - lp2)

        hp = (1.0 - hp_alpha) * (hp_prev + lp2 - hp_in_prev)
        hp_in_prev = lp2
        hp_prev = hp

        pan = pan_start + (pan_end - pan_start) * t
        gl, gr = pan_gains(pan)
        val = hp * env * amp
        buf_l[idx] += val * gl
        buf_r[idx] += val * gr


def add_click(buf_l, buf_r, start_s, pitch=1.0, amp=0.34, pan=0.0):
    add_filtered_noise(buf_l, buf_r, start_s, 0.014, amp * 0.75, 0.18 * pitch, 0.42 * pitch, hp_alpha=0.14, pan_start=pan, pan_end=pan, shape=0.8)
    add_damped_tone(buf_l, buf_r, start_s, 0.042, 340.0 * pitch, 145.0 * pitch, amp * 0.62, pan=pan, decay=11.0, attack_s=0.0015)
    add_damped_tone(buf_l, buf_r, start_s + 0.001, 0.018, 1680.0 * pitch, 920.0 * pitch, amp * 0.18, pan=pan, decay=16.0, attack_s=0.001)


def add_select_tick(buf_l, buf_r, start_s, pitch=1.0, amp=0.22, pan=0.0):
    """Subtle crisp paper-marker glide tick when selecting text."""
    add_filtered_noise(buf_l, buf_r, start_s, 0.14, amp * 0.7, 0.09 * pitch, 0.24 * pitch, hp_alpha=0.12, pan_start=-0.18, pan_end=0.18, shape=1.2)
    add_damped_tone(buf_l, buf_r, start_s + 0.02, 0.03, 980.0 * pitch, 1260.0 * pitch, amp * 0.26, pan=pan, decay=14.0, attack_s=0.002)


def add_highlight(buf_l, buf_r, start_s, amp=0.32):
    """Velvety highlighter swipe + warm confirmation pop."""
    add_filtered_noise(buf_l, buf_r, start_s, 0.18, amp * 0.62, 0.07, 0.26, hp_alpha=0.09, pan_start=-0.26, pan_end=0.26, shape=1.15)
    add_damped_tone(buf_l, buf_r, start_s + 0.04, 0.11, 380.0, 820.0, amp * 0.56, pan=0.05, decay=8.5, attack_s=0.004, harmonics=[(2.0, 0.14)])
    add_damped_tone(buf_l, buf_r, start_s + 0.07, 0.24, 784.0, 784.0, amp * 0.28, pan=-0.08, decay=6.5, attack_s=0.008)


def add_type_key(buf_l, buf_r, start_s, pitch=1.0, amp=0.22, pan=0.0):
    add_filtered_noise(buf_l, buf_r, start_s, 0.011, amp * 0.9, 0.22 * pitch, 0.50 * pitch, hp_alpha=0.22, pan_start=pan, pan_end=pan, shape=0.7)
    add_damped_tone(buf_l, buf_r, start_s + 0.001, 0.026, 260.0 * pitch, 120.0 * pitch, amp * 0.48, pan=pan, decay=14.0, attack_s=0.001)
    add_damped_tone(buf_l, buf_r, start_s, 0.012, 2400.0 * pitch, 1400.0 * pitch, amp * 0.12, pan=pan, decay=18.0, attack_s=0.0008)


def add_pop(buf_l, buf_r, start_s, pitch=1.0, amp=0.28, pan=0.0):
    add_damped_tone(buf_l, buf_r, start_s, 0.075, 290.0 * pitch, 720.0 * pitch, amp * 0.65, pan=pan, decay=9.5, attack_s=0.003)
    add_damped_tone(buf_l, buf_r, start_s + 0.006, 0.045, 760.0 * pitch, 1080.0 * pitch, amp * 0.22, pan=pan, decay=12.0, attack_s=0.003)


def add_whoosh(buf_l, buf_r, start_s, dur_s=0.38, amp=0.22, deep=False):
    if deep:
        add_filtered_noise(buf_l, buf_r, start_s, dur_s, amp * 1.15, 0.015, 0.11, hp_alpha=0.015, pan_start=-0.35, pan_end=0.35, shape=1.7)
        add_damped_tone(buf_l, buf_r, start_s + dur_s * 0.22, dur_s * 0.6, 110.0, 58.0, amp * 0.38, pan=0.0, decay=4.5, attack_s=0.06)
    else:
        add_filtered_noise(buf_l, buf_r, start_s, dur_s, amp, 0.025, 0.18, hp_alpha=0.03, pan_start=-0.28, pan_end=0.28, shape=1.5)


def add_card_fly(buf_l, buf_r, start_s, pitch=1.0, amp=0.24, pan=0.0):
    """Tight kinetic 3D card fly-in swoosh + subtle tactile lock click."""
    add_filtered_noise(buf_l, buf_r, start_s, 0.20, amp * 0.92, 0.04 * pitch, 0.30 * pitch, hp_alpha=0.06, pan_start=pan - 0.25, pan_end=pan + 0.25, shape=1.35)
    add_damped_tone(buf_l, buf_r, start_s + 0.11, 0.045, 320.0 * pitch, 180.0 * pitch, amp * 0.36, pan=pan, decay=11.0, attack_s=0.002)


def add_bento_reveal(buf_l, buf_r, start_s, amp=0.30):
    """Expansive warm chord swell + deep airy pull-back for the 3D Bento Grid finale."""
    add_whoosh(buf_l, buf_r, start_s, dur_s=0.52, amp=amp * 0.72, deep=True)
    chord = [(220.0, -0.32, 0.02), (329.63, 0.25, 0.06), (440.0, -0.14, 0.10), (554.37, 0.18, 0.14), (659.25, 0.0, 0.18)]
    for freq, pan, off in chord:
        add_damped_tone(buf_l, buf_r, start_s + off, 1.15, freq, freq * 1.003, amp * 0.34, pan=pan, decay=2.8, attack_s=0.035, harmonics=[(2.0, 0.14)])


def add_page_turn(buf_l, buf_r, start_s, amp=0.18):
    add_filtered_noise(buf_l, buf_r, start_s, 0.16, amp * 0.85, 0.08, 0.28, hp_alpha=0.09, pan_start=-0.2, pan_end=0.15, shape=1.2)
    add_filtered_noise(buf_l, buf_r, start_s + 0.09, 0.14, amp * 0.55, 0.06, 0.20, hp_alpha=0.07, pan_start=0.05, pan_end=0.25, shape=1.4)


def add_theme_switch(buf_l, buf_r, start_s, amp=0.22):
    add_damped_tone(buf_l, buf_r, start_s, 0.28, 120.0, 54.0, amp * 0.65, pan=0.0, decay=6.0, attack_s=0.004)
    notes = [(293.66, -0.22, 0.0), (440.0, 0.18, 0.045), (554.37, -0.08, 0.09), (659.25, 0.10, 0.135)]
    for freq, pan, offset in notes:
        add_damped_tone(
            buf_l, buf_r, start_s + offset, 0.85, freq, freq * 0.998, amp * 0.55,
            pan=pan, decay=3.6, attack_s=0.018, harmonics=[(2.0, 0.16), (3.0, 0.05)]
        )


def add_success(buf_l, buf_r, start_s, pitch=1.0, amp=0.24):
    add_damped_tone(buf_l, buf_r, start_s, 0.24, 587.33 * pitch, 587.33 * pitch, amp * 0.65, pan=-0.12, decay=7.5, attack_s=0.004, harmonics=[(2.0, 0.14)])
    add_damped_tone(buf_l, buf_r, start_s + 0.085, 0.38, 880.0 * pitch, 880.0 * pitch, amp * 0.72, pan=0.12, decay=5.8, attack_s=0.004, harmonics=[(2.0, 0.12)])


def add_ai_sparkle(buf_l, buf_r, start_s, amp=0.18):
    for idx, freq in enumerate([523.25, 659.25, 783.99, 1046.5]):
        add_damped_tone(buf_l, buf_r, start_s + idx * 0.045, 0.42, freq, freq, amp * (0.48 - idx * 0.06), pan=-0.22 + idx * 0.14, decay=5.6, attack_s=0.012, harmonics=[(2.0, 0.12)])


def add_sparkle(buf_l, buf_r, start_s, pitch=1.0, amp=0.30):
    """High-energy climax beat hit: sub thump + crystalline shimmer sweep."""
    add_damped_tone(buf_l, buf_r, start_s, 0.32, 92.0 * pitch, 42.0, amp * 0.72, pan=0.0, decay=6.5, attack_s=0.004)
    add_filtered_noise(buf_l, buf_r, start_s, 0.24, amp * 0.45, 0.06, 0.36, hp_alpha=0.10, pan_start=-0.35, pan_end=0.35, shape=1.3)
    for idx, freq in enumerate([880.0, 1174.66, 1567.98, 2093.0]):
        add_damped_tone(buf_l, buf_r, start_s + idx * 0.032, 0.36, freq * pitch, freq * pitch * 1.01, amp * (0.30 - idx * 0.04), pan=-0.28 + idx * 0.19, decay=7.5, attack_s=0.006)


def add_chime(buf_l, buf_r, start_s, amp=0.30):
    """Signature warm cinematic brand-reveal bronze bell + lush sub bloom."""
    add_damped_tone(buf_l, buf_r, start_s, 1.4, 73.42, 73.42, amp * 0.55, pan=0.0, decay=2.4, attack_s=0.025, harmonics=[(2.0, 0.22)])
    notes = [(293.66, -0.25, 0.0), (440.0, 0.22, 0.05), (587.33, -0.10, 0.11), (880.0, 0.14, 0.18), (1108.73, 0.0, 0.25)]
    for freq, pan, off in notes:
        add_damped_tone(buf_l, buf_r, start_s + off, 1.8, freq, freq, amp * 0.36, pan=pan, decay=2.2, attack_s=0.015, harmonics=[(2.0, 0.15), (3.0, 0.05)])


def add_riser(buf_l, buf_r, start_s, dur_s=0.85, amp=0.24):
    n = int(dur_s * SAMPLE_RATE)
    s0 = int(start_s * SAMPLE_RATE)
    if s0 >= len(buf_l) or n <= 0:
        return
    lp = 0.0
    phase = 0.0
    for i in range(n):
        idx = s0 + i
        if idx >= len(buf_l):
            break
        t = i / n
        env = (t ** 2.1) * (1.0 - max(0.0, (t - 0.92) / 0.08))
        alpha = 0.015 + 0.24 * (t ** 1.8)
        lp += alpha * (random.uniform(-1.0, 1.0) - lp)
        f = 75.0 + 195.0 * (t ** 2.0)
        phase += 2.0 * math.pi * f / SAMPLE_RATE
        val = (lp * 0.85 + math.sin(phase) * 0.26) * env * amp
        buf_l[idx] += val * 0.98
        buf_r[idx] += val * 1.02


def add_impact(buf_l, buf_r, start_s, amp=0.40):
    add_damped_tone(buf_l, buf_r, start_s, 0.62, 76.0, 32.0, amp * 0.88, pan=0.0, decay=4.8, attack_s=0.004, harmonics=[(2.0, 0.20)])
    add_filtered_noise(buf_l, buf_r, start_s, 0.18, amp * 0.38, 0.09, 0.03, hp_alpha=0.02, pan_start=0.0, pan_end=0.0, shape=1.1)


def add_bubble(buf_l, buf_r, start_s, pitch=1.0, amp=0.34, pan=0.0):
    add_damped_tone(buf_l, buf_r, start_s, 0.055, 240.0 * pitch, 890.0 * pitch, amp * 0.78, pan=pan, decay=11.0, attack_s=0.002)
    add_damped_tone(buf_l, buf_r, start_s + 0.004, 0.032, 920.0 * pitch, 1340.0 * pitch, amp * 0.24, pan=pan, decay=15.0, attack_s=0.002)


def add_clink(buf_l, buf_r, start_s, pitch=1.0, amp=0.22, pan=0.0):
    add_damped_tone(buf_l, buf_r, start_s, 0.22, 2180.0 * pitch, 2170.0 * pitch, amp * 0.55, pan=pan, decay=12.0, attack_s=0.001, harmonics=[(2.76, 0.22)])


def add_swish(buf_l, buf_r, start_s, dur_s=0.22, amp=0.24):
    add_filtered_noise(buf_l, buf_r, start_s, dur_s, amp, 0.05, 0.34, hp_alpha=0.06, pan_start=-0.35, pan_end=0.35, shape=1.3)


def add_confetti_pop(buf_l, buf_r, start_s, amp=0.30):
    add_damped_tone(buf_l, buf_r, start_s, 0.06, 220.0, 980.0, amp * 0.85, pan=0.0, decay=10.0, attack_s=0.0015)
    add_filtered_noise(buf_l, buf_r, start_s + 0.01, 0.14, amp * 0.45, 0.12, 0.36, hp_alpha=0.14, pan_start=-0.3, pan_end=0.3, shape=1.2)
    add_success(buf_l, buf_r, start_s + 0.03, pitch=1.12, amp=amp * 0.72)


def add_ding(buf_l, buf_r, start_s, pitch=1.0, amp=0.30, pan=0.0):
    """Crisp crystalline achievement ding for leaderboard reveal."""
    add_damped_tone(buf_l, buf_r, start_s, 0.55, 1318.51 * pitch, 1318.51 * pitch, amp * 0.72, pan=pan, decay=5.2, attack_s=0.002, harmonics=[(2.0, 0.22), (3.0, 0.08)])
    add_damped_tone(buf_l, buf_r, start_s + 0.06, 0.72, 1760.0 * pitch, 1760.0 * pitch, amp * 0.56, pan=-pan * 0.5, decay=4.2, attack_s=0.003, harmonics=[(2.0, 0.14)])


def add_dive_whoosh(buf_l, buf_r, start_s, dur_s=2.1, amp=0.34):
    """Cinematic gravity-plunge falling whoosh + sub-bass drop + landing cushion for half-chapter dive."""
    n = int(dur_s * SAMPLE_RATE)
    s0 = int(start_s * SAMPLE_RATE)
    if s0 >= len(buf_l) or n <= 0:
        return
    lp1 = lp2 = 0.0
    b0 = b1 = b2 = 0.0
    phase = 0.0
    for i in range(n):
        idx = s0 + i
        if idx >= len(buf_l):
            break
        t = i / n
        env = (math.sin(t * math.pi) ** 1.35) * (0.65 + 0.65 * math.exp(-((t - 0.56) / 0.24) ** 2))
        white = random.uniform(-1.0, 1.0)
        b0 = 0.997 * b0 + white * 0.029
        b1 = 0.985 * b1 + white * 0.032
        b2 = 0.950 * b2 + white * 0.048
        pink = (b0 + b1 + b2 + white * 0.09) * 1.9
        alpha = 0.02 + 0.26 * (math.sin(t * math.pi) ** 1.4)
        lp1 += alpha * (pink - lp1)
        lp2 += alpha * 0.85 * (lp1 - lp2)
        f = 135.0 * ((36.0 / 135.0) ** (t ** 0.85))
        phase += 2.0 * math.pi * f / SAMPLE_RATE
        sub = math.sin(phase) * (math.sin(t * math.pi) ** 1.2) * 0.38
        pan = -0.25 + 0.5 * t
        gl, gr = pan_gains(pan)
        val = (lp2 * 0.82 + sub) * env * amp
        buf_l[idx] += val * gl
        buf_r[idx] += val * gr
    add_damped_tone(buf_l, buf_r, start_s + dur_s * 0.92, 0.38, 86.0, 38.0, amp * 0.52, pan=0.0, decay=6.2, attack_s=0.008)

def main():
    if len(sys.argv) < 3:
        print("Usage: python sfx.py <events.json> <out.wav>", file=sys.stderr)
        sys.exit(1)

    events_path = sys.argv[1]
    out_wav = sys.argv[2]
    with open(events_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    total_s = max(0.5, float(data.get("duration", 1.0)) + 0.25)
    n = int(total_s * SAMPLE_RATE)
    buf_l = [0.0] * n
    buf_r = [0.0] * n

    random.seed(2026)

    click_idx = 0
    type_idx = 0
    pop_idx = 0
    success_idx = 0
    card_idx = 0
    sparkle_idx = 0

    for ev in data.get("events", []):
        kind = ev.get("type", "")
        t = max(0.0, float(ev.get("time", 0.0)))
        vol = float(ev.get("vol", ev.get("gain", 1.0)))

        if kind == "click":
            frac = ((click_idx * 0.6180339887) % 1.0) - 0.5
            pitch = 1.0 + frac * 0.15
            click_idx += 1
            add_click(buf_l, buf_r, t, pitch=pitch, amp=0.34 * vol, pan=frac * 0.22)

        elif kind == "select_tick":
            frac = ((click_idx * 0.6180339887) % 1.0) - 0.5
            click_idx += 1
            add_select_tick(buf_l, buf_r, t, pitch=1.0 + frac * 0.1, amp=0.24 * vol, pan=frac * 0.18)

        elif kind == "highlight":
            add_highlight(buf_l, buf_r, t, amp=0.34 * vol)

        elif kind == "type":
            frac = ((type_idx * 0.6180339887) % 1.0) - 0.5
            type_idx += 1
            add_type_key(buf_l, buf_r, t, pitch=1.0 + frac * 0.18, amp=0.22 * vol, pan=frac * 0.30)

        elif kind == "pop":
            frac = ((pop_idx * 0.6180339887) % 1.0) - 0.5
            pop_idx += 1
            add_pop(buf_l, buf_r, t, pitch=1.0 + frac * 0.14, amp=0.28 * vol, pan=frac * 0.18)

        elif kind == "whoosh":
            add_whoosh(buf_l, buf_r, t, dur_s=float(ev.get("dur", 0.36)), amp=0.22 * vol, deep=False)

        elif kind == "whoosh_deep":
            add_whoosh(buf_l, buf_r, t, dur_s=float(ev.get("dur", 0.58)), amp=0.26 * vol, deep=True)

        elif kind == "card_fly":
            frac = ((card_idx * 0.6180339887) % 1.0) - 0.5
            pan = -0.22 if card_idx % 2 == 0 else 0.22
            card_idx += 1
            add_card_fly(buf_l, buf_r, t, pitch=1.0 + frac * 0.18, amp=0.25 * vol, pan=pan)

        elif kind == "bento_reveal":
            add_bento_reveal(buf_l, buf_r, t, amp=0.30 * vol)

        elif kind == "page_turn":
            add_page_turn(buf_l, buf_r, t, amp=0.20 * vol)

        elif kind == "theme":
            add_theme_switch(buf_l, buf_r, t, amp=0.22 * vol)

        elif kind == "success":
            pitch = 1.0 + min(0.24, success_idx * 0.06)
            success_idx += 1
            add_success(buf_l, buf_r, t, pitch=pitch, amp=0.26 * vol)

        elif kind == "ai_sparkle":
            add_ai_sparkle(buf_l, buf_r, t, amp=0.19 * vol)

        elif kind == "sparkle":
            pitch = 1.0 + sparkle_idx * 0.08
            sparkle_idx += 1
            add_sparkle(buf_l, buf_r, t, pitch=pitch, amp=0.32 * vol)

        elif kind == "chime":
            add_chime(buf_l, buf_r, t, amp=0.32 * vol)

        elif kind == "riser":
            add_riser(buf_l, buf_r, t, dur_s=float(ev.get("dur", 0.85)), amp=0.24 * vol)

        elif kind == "bubble":
            frac = ((pop_idx * 0.6180339887) % 1.0) - 0.5
            pop_idx += 1
            add_bubble(buf_l, buf_r, t, pitch=1.0 + frac * 0.16, amp=0.34 * vol, pan=frac * 0.22)

        elif kind == "clink":
            add_clink(buf_l, buf_r, t, pitch=1.0, amp=0.22 * vol)

        elif kind == "swish":
            add_swish(buf_l, buf_r, t, dur_s=float(ev.get("dur", 0.22)), amp=0.25 * vol)

        elif kind == "confetti_pop":
            add_confetti_pop(buf_l, buf_r, t, amp=0.30 * vol)

        elif kind == "dive_whoosh":
            add_dive_whoosh(buf_l, buf_r, t, dur_s=float(ev.get("dur", 2.1)), amp=0.34 * vol)

        elif kind == "ding":
            add_ding(buf_l, buf_r, t, pitch=float(ev.get("pitch", 1.0)), amp=0.30 * vol)

        elif kind == "impact":
            add_impact(buf_l, buf_r, t, amp=0.40 * vol)

    with wave.open(out_wav, "w") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        frames = bytearray(n * 4)
        pack_into = struct.pack_into
        for i in range(n):
            lv = int(soft_limit(buf_l[i]) * 32767.0)
            rv = int(soft_limit(buf_r[i]) * 32767.0)
            pack_into("<hh", frames, i * 4, lv, rv)
        wf.writeframes(frames)


if __name__ == "__main__":
    main()
