"""
Bookzi Video Studio — Studio-Grade Organic SFX Engine (v4.0)
Pure Python stdlib (zero external dependencies), 48kHz 16-bit stereo WAV.

IMPORTANT:
- NO synthetic sine-wave background pad! Background music is mixed separately
  from real music tracks (e.g. assets/music/trailer-music.mp3 via download-music.mjs).
- Every click & keystroke uses organic filtered-noise transients + damped body
  with non-repeating golden-ratio pitch variation so it never sounds robotic.
- Warm tanh soft-clipping master limiter prevents any digital distortion.
"""
import json
import math
import random
import struct
import sys
import wave

SAMPLE_RATE = 48000


def soft_limit(x):
    # Warm analog-style soft limiter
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
    """Smooth bandpass-swept pink-ish noise for airy whooshes, paper turns, and tactile transients."""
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
        # Fast pink noise approximation (3-pole)
        white = random.uniform(-1.0, 1.0)
        b0 = 0.997 * b0 + white * 0.029
        b1 = 0.985 * b1 + white * 0.032
        b2 = 0.950 * b2 + white * 0.048
        pink = (b0 + b1 + b2 + white * 0.09) * 1.8

        # Swept 2-pole lowpass
        alpha = lp_start + (lp_end - lp_start) * math.sin(t * math.pi)
        lp1 += alpha * (pink - lp1)
        lp2 += alpha * 0.85 * (lp1 - lp2)

        # Gentle highpass to remove rumble
        hp = (1.0 - hp_alpha) * (hp_prev + lp2 - hp_in_prev)
        hp_in_prev = lp2
        hp_prev = hp

        pan = pan_start + (pan_end - pan_start) * t
        gl, gr = pan_gains(pan)
        val = hp * env * amp
        buf_l[idx] += val * gl
        buf_r[idx] += val * gr


def add_click(buf_l, buf_r, start_s, pitch=1.0, amp=0.34, pan=0.0):
    """Organic Apple-trackpad / warm wooden tactile thock (never a raw sine beep)."""
    # 1. Micro transient snap (6ms filtered noise)
    add_filtered_noise(buf_l, buf_r, start_s, 0.014, amp * 0.75, 0.18 * pitch, 0.42 * pitch, hp_alpha=0.14, pan_start=pan, pan_end=pan, shape=0.8)
    # 2. Warm wooden resonant body (short damped thock)
    add_damped_tone(buf_l, buf_r, start_s, 0.042, 340.0 * pitch, 145.0 * pitch, amp * 0.62, pan=pan, decay=11.0, attack_s=0.0015)
    # 3. Crisp upper tap overtone
    add_damped_tone(buf_l, buf_r, start_s + 0.001, 0.018, 1680.0 * pitch, 920.0 * pitch, amp * 0.18, pan=pan, decay=16.0, attack_s=0.001)


def add_type_key(buf_l, buf_r, start_s, pitch=1.0, amp=0.22, pan=0.0):
    """Soft, warm mechanical/laptop keystroke for editorial typing hooks & AI prompts."""
    add_filtered_noise(buf_l, buf_r, start_s, 0.011, amp * 0.9, 0.22 * pitch, 0.50 * pitch, hp_alpha=0.22, pan_start=pan, pan_end=pan, shape=0.7)
    add_damped_tone(buf_l, buf_r, start_s + 0.001, 0.026, 260.0 * pitch, 120.0 * pitch, amp * 0.48, pan=pan, decay=14.0, attack_s=0.001)
    add_damped_tone(buf_l, buf_r, start_s, 0.012, 2400.0 * pitch, 1400.0 * pitch, amp * 0.12, pan=pan, decay=18.0, attack_s=0.0008)


def add_pop(buf_l, buf_r, start_s, pitch=1.0, amp=0.28, pan=0.0):
    """Warm Addx-style organic bubble pop for saving words, highlights, and UI reveals."""
    add_damped_tone(buf_l, buf_r, start_s, 0.075, 290.0 * pitch, 720.0 * pitch, amp * 0.65, pan=pan, decay=9.5, attack_s=0.003)
    add_damped_tone(buf_l, buf_r, start_s + 0.006, 0.045, 760.0 * pitch, 1080.0 * pitch, amp * 0.22, pan=pan, decay=12.0, attack_s=0.003)


def add_whoosh(buf_l, buf_r, start_s, dur_s=0.38, amp=0.20, deep=False):
    """Silky, warm airy transition sweep (never harsh white noise)."""
    if deep:
        add_filtered_noise(buf_l, buf_r, start_s, dur_s, amp * 1.15, 0.015, 0.11, hp_alpha=0.015, pan_start=-0.35, pan_end=0.35, shape=1.7)
        add_damped_tone(buf_l, buf_r, start_s + dur_s * 0.22, dur_s * 0.6, 110.0, 58.0, amp * 0.35, pan=0.0, decay=4.5, attack_s=0.06)
    else:
        add_filtered_noise(buf_l, buf_r, start_s, dur_s, amp, 0.025, 0.18, hp_alpha=0.03, pan_start=-0.28, pan_end=0.28, shape=1.5)


def add_page_turn(buf_l, buf_r, start_s, amp=0.18):
    """Delicate soft paper rustle when entering/scrolling a book."""
    add_filtered_noise(buf_l, buf_r, start_s, 0.16, amp * 0.85, 0.08, 0.28, hp_alpha=0.09, pan_start=-0.2, pan_end=0.15, shape=1.2)
    add_filtered_noise(buf_l, buf_r, start_s + 0.09, 0.14, amp * 0.55, 0.06, 0.20, hp_alpha=0.07, pan_start=0.05, pan_end=0.25, shape=1.4)


def add_theme_switch(buf_l, buf_r, start_s, amp=0.18):
    """Warm Rhodes-like bronze harmonic shimmer for Light -> Dark mode transformation."""
    notes = [(293.66, -0.22, 0.0), (440.0, 0.18, 0.045), (554.37, -0.08, 0.09), (659.25, 0.10, 0.135)]
    for freq, pan, offset in notes:
        add_damped_tone(
            buf_l, buf_r, start_s + offset, 0.85, freq, freq * 0.998, amp * 0.55,
            pan=pan, decay=3.6, attack_s=0.018, harmonics=[(2.0, 0.16), (3.0, 0.05)]
        )


def add_success(buf_l, buf_r, start_s, pitch=1.0, amp=0.24):
    """Crisp ascending two-note marimba/wood chime for match & achievements."""
    add_damped_tone(buf_l, buf_r, start_s, 0.24, 587.33 * pitch, 587.33 * pitch, amp * 0.65, pan=-0.12, decay=7.5, attack_s=0.004, harmonics=[(2.0, 0.14)])
    add_damped_tone(buf_l, buf_r, start_s + 0.085, 0.38, 880.0 * pitch, 880.0 * pitch, amp * 0.72, pan=0.12, decay=5.8, attack_s=0.004, harmonics=[(2.0, 0.12)])


def add_ai_sparkle(buf_l, buf_r, start_s, amp=0.15):
    """Ultra-subtle warm crystalline pulse when AI starts answering."""
    for idx, freq in enumerate([523.25, 659.25, 783.99, 1046.5]):
        add_damped_tone(buf_l, buf_r, start_s + idx * 0.045, 0.36, freq, freq, amp * (0.45 - idx * 0.06), pan=-0.2 + idx * 0.13, decay=6.2, attack_s=0.012)


def add_riser(buf_l, buf_r, start_s, dur_s=0.9, amp=0.22):
    """Smooth cinematic air swell leading into a beat drop or Act transition."""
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
        alpha = 0.015 + 0.22 * (t ** 1.8)
        lp += alpha * (random.uniform(-1.0, 1.0) - lp)
        f = 75.0 + 185.0 * (t ** 2.0)
        phase += 2.0 * math.pi * f / SAMPLE_RATE
        val = (lp * 0.85 + math.sin(phase) * 0.25) * env * amp
        buf_l[idx] += val * 0.98
        buf_r[idx] += val * 1.02


def add_impact(buf_l, buf_r, start_s, amp=0.38):
    """Controlled warm cinematic sub-bass thump for beat drops and final reveal."""
    add_damped_tone(buf_l, buf_r, start_s, 0.55, 72.0, 34.0, amp * 0.85, pan=0.0, decay=5.2, attack_s=0.005, harmonics=[(2.0, 0.18)])
    add_filtered_noise(buf_l, buf_r, start_s, 0.16, amp * 0.35, 0.08, 0.03, hp_alpha=0.02, pan_start=0.0, pan_end=0.0, shape=1.1)



def add_bubble(buf_l, buf_r, start_s, pitch=1.0, amp=0.34, pan=0.0):
    """Addx 00:00 crisp hollow water-drop / bubble pop."""
    add_damped_tone(buf_l, buf_r, start_s, 0.055, 240.0 * pitch, 890.0 * pitch, amp * 0.78, pan=pan, decay=11.0, attack_s=0.002)
    add_damped_tone(buf_l, buf_r, start_s + 0.004, 0.032, 920.0 * pitch, 1340.0 * pitch, amp * 0.24, pan=pan, decay=15.0, attack_s=0.002)


def add_clink(buf_l, buf_r, start_s, pitch=1.0, amp=0.20, pan=0.0):
    """Addx 00:03 delicate warm ceramic/glass ping."""
    add_damped_tone(buf_l, buf_r, start_s, 0.22, 2180.0 * pitch, 2170.0 * pitch, amp * 0.55, pan=pan, decay=12.0, attack_s=0.001, harmonics=[(2.76, 0.22)])


def add_swish(buf_l, buf_r, start_s, dur_s=0.22, amp=0.24):
    """Addx 00:02 tight fast air swish."""
    add_filtered_noise(buf_l, buf_r, start_s, dur_s, amp, 0.05, 0.34, hp_alpha=0.06, pan_start=-0.35, pan_end=0.35, shape=1.3)


def add_confetti_pop(buf_l, buf_r, start_s, amp=0.30):
    """LangEase 00:13 celebratory cork/pop + warm shimmer."""
    add_damped_tone(buf_l, buf_r, start_s, 0.06, 220.0, 980.0, amp * 0.85, pan=0.0, decay=10.0, attack_s=0.0015)
    add_filtered_noise(buf_l, buf_r, start_s + 0.01, 0.14, amp * 0.45, 0.12, 0.36, hp_alpha=0.14, pan_start=-0.3, pan_end=0.3, shape=1.2)
    add_success(buf_l, buf_r, start_s + 0.03, pitch=1.12, amp=amp * 0.72)

def add_select_tick(buf_l, buf_r, start_s, amp=0.22):
    """Crisp soft tactile tick for word-by-word text selection."""
    add_filtered_noise(buf_l, buf_r, start_s, 0.018, amp * 0.72, 0.24, 0.46, hp_alpha=0.18, pan_start=0.0, pan_end=0.0, shape=0.9)
    add_damped_tone(buf_l, buf_r, start_s, 0.036, 980.0, 520.0, amp * 0.36, pan=0.0, decay=15.0, attack_s=0.001)


def add_card_fly(buf_l, buf_r, start_s, pitch=1.0, amp=0.26):
    """Silky 3D card fly-in whoosh + crisp glass snap."""
    add_filtered_noise(buf_l, buf_r, start_s, 0.26, amp * 0.85, 0.04, 0.26, hp_alpha=0.05, pan_start=-0.32, pan_end=0.32, shape=1.4)
    add_damped_tone(buf_l, buf_r, start_s + 0.09, 0.14, 420.0 * pitch, 240.0 * pitch, amp * 0.42, pan=0.0, decay=10.5, attack_s=0.003)
    add_clink(buf_l, buf_r, start_s + 0.10, pitch=pitch * 0.92, amp=amp * 0.38)


def add_bento_reveal(buf_l, buf_r, start_s, amp=0.32):
    """Warm expansive sub swell + golden harmonic bloom for 3x3 Bento Wall reveal."""
    add_impact(buf_l, buf_r, start_s, amp=amp * 0.68)
    for idx, freq in enumerate([293.66, 440.0, 587.33, 880.0]):
        add_damped_tone(buf_l, buf_r, start_s + idx * 0.035, 0.92, freq, freq * 0.998, amp * 0.28, pan=-0.28 + idx * 0.18, decay=3.4, attack_s=0.02, harmonics=[(2.0, 0.10)])


def add_sparkle(buf_l, buf_r, start_s, amp=0.26):
    """Bright golden kinetic burst chime for Act 4 Chorus #2 beats."""
    add_damped_tone(buf_l, buf_r, start_s, 0.18, 92.0, 44.0, amp * 0.55, pan=0.0, decay=7.5, attack_s=0.004)
    for idx, freq in enumerate([880.0, 1174.66, 1760.0]):
        add_damped_tone(buf_l, buf_r, start_s + idx * 0.028, 0.46, freq, freq, amp * (0.34 - idx * 0.06), pan=-0.2 + idx * 0.2, decay=5.8, attack_s=0.005)


def add_chime(buf_l, buf_r, start_s, amp=0.30):
    """Warm resonant signature brand outro chime."""
    notes = [(261.63, -0.25, 0.0), (392.0, 0.22, 0.04), (523.25, -0.10, 0.08), (659.25, 0.14, 0.12), (783.99, 0.0, 0.16)]
    for freq, pan, offset in notes:
        add_damped_tone(buf_l, buf_r, start_s + offset, 1.35, freq, freq * 0.999, amp * 0.36, pan=pan, decay=2.8, attack_s=0.014, harmonics=[(2.0, 0.14)])


def main():
    if len(sys.argv) < 3:
        print("Usage: python sfx.py <events.json> <out.wav>", file=sys.stderr)
        sys.exit(1)

    events_path = sys.argv[1]
    out_wav = sys.argv[2]
    with open(events_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    total_s = max(0.5, float(data.get("duration", 1.0)) + 0.15)
    n = int(total_s * SAMPLE_RATE)
    buf_l = [0.0] * n
    buf_r = [0.0] * n

    random.seed(2026)

    # Golden-ratio non-repeating pitch sequences
    click_idx = 0
    type_idx = 0
    pop_idx = 0
    success_idx = 0
    card_idx = 0

    for ev in data.get("events", []):
        kind = ev.get("type", "")
        t = max(0.0, float(ev.get("time", 0.0)))
        vol = float(ev.get("vol", 1.0))

        if kind == "click":
            frac = ((click_idx * 0.6180339887) % 1.0) - 0.5
            pitch = 1.0 + frac * 0.15  # 0.925 .. 1.075
            pan = frac * 0.22
            click_idx += 1
            add_click(buf_l, buf_r, t, pitch=pitch, amp=0.34 * vol, pan=pan)

        elif kind == "type":
            frac = ((type_idx * 0.6180339887) % 1.0) - 0.5
            pitch = 1.0 + frac * 0.18
            pan = frac * 0.30
            type_idx += 1
            add_type_key(buf_l, buf_r, t, pitch=pitch, amp=0.22 * vol, pan=pan)

        elif kind == "pop":
            frac = ((pop_idx * 0.6180339887) % 1.0) - 0.5
            pitch = 1.0 + frac * 0.14
            pop_idx += 1
            add_pop(buf_l, buf_r, t, pitch=pitch, amp=0.28 * vol, pan=frac * 0.18)

        elif kind == "whoosh":
            add_whoosh(buf_l, buf_r, t, dur_s=float(ev.get("dur", 0.36)), amp=0.20 * vol, deep=False)

        elif kind == "whoosh_deep":
            add_whoosh(buf_l, buf_r, t, dur_s=float(ev.get("dur", 0.58)), amp=0.24 * vol, deep=True)

        elif kind == "page_turn":
            add_page_turn(buf_l, buf_r, t, amp=0.18 * vol)

        elif kind == "theme":
            add_theme_switch(buf_l, buf_r, t, amp=0.19 * vol)

        elif kind == "success":
            pitch = 1.0 + min(0.24, success_idx * 0.06)
            success_idx += 1
            add_success(buf_l, buf_r, t, pitch=pitch, amp=0.24 * vol)

        elif kind == "ai_sparkle":
            add_ai_sparkle(buf_l, buf_r, t, amp=0.16 * vol)

        elif kind == "riser":
            add_riser(buf_l, buf_r, t, dur_s=float(ev.get("dur", 0.85)), amp=0.22 * vol)

        elif kind == "bubble":
            frac = ((pop_idx * 0.6180339887) % 1.0) - 0.5
            pop_idx += 1
            add_bubble(buf_l, buf_r, t, pitch=1.0 + frac * 0.16, amp=0.34 * vol, pan=frac * 0.22)

        elif kind == "clink":
            add_clink(buf_l, buf_r, t, pitch=1.0, amp=0.20 * vol)

        elif kind == "swish":
            add_swish(buf_l, buf_r, t, dur_s=float(ev.get("dur", 0.22)), amp=0.24 * vol)

        elif kind == "confetti_pop":
            add_confetti_pop(buf_l, buf_r, t, amp=0.30 * vol)

        elif kind == "select_tick":
            add_select_tick(buf_l, buf_r, t, amp=0.22 * vol)

        elif kind == "card_fly":
            pitch = 0.94 + min(0.28, card_idx * 0.032)
            card_idx += 1
            add_card_fly(buf_l, buf_r, t, pitch=pitch, amp=0.26 * vol)

        elif kind == "bento_reveal":
            add_bento_reveal(buf_l, buf_r, t, amp=0.32 * vol)

        elif kind == "sparkle":
            add_sparkle(buf_l, buf_r, t, amp=0.26 * vol)

        elif kind == "chime":
            add_chime(buf_l, buf_r, t, amp=0.30 * vol)

        elif kind == "impact":
            add_impact(buf_l, buf_r, t, amp=0.38 * vol)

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
