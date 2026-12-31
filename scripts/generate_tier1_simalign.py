"""
scripts/generate_tier1_simalign.py
-------------------------------------------------------------------------------
Offline Tier-1 word/phrase alignment generator using SimAlign (`xlm-roberta-base`,
`itermax`) that preserves split Persian compound verbs and outputs exact UTF-16
`AlignmentPair[]` offsets matching JS `String.length`.

Install once:
    pip install simalign torch

Run:
    python scripts/generate_tier1_simalign.py
-------------------------------------------------------------------------------
"""

import json
import re
from simalign import SentenceAligner

TOKEN_RE = re.compile(r"[\w\u200c'’]+", re.UNICODE)


def utf16_len(s: str) -> int:
    return len(s.encode("utf-16-le")) // 2


def tokenize_utf16(text: str):
    """Returns list of (token, start_utf16, end_utf16) aligned with JS String.length."""
    tokens = []
    for m in TOKEN_RE.finditer(text):
        s_u16 = utf16_len(text[: m.start()])
        e_u16 = s_u16 + utf16_len(m.group(0))
        tokens.append((m.group(0), s_u16, e_u16))
    return tokens


def build_tier1_pairs(aligner: SentenceAligner, en: str, fa: str):
    en_toks = tokenize_utf16(en)
    fa_toks = tokenize_utf16(fa)
    if not en_toks or not fa_toks:
        return []

    res = aligner.get_word_aligns([t[0] for t in en_toks], [t[0] for t in fa_toks])
    edges = res["itermax"]

    by_en = {}
    for ei, fi in edges:
        by_en.setdefault(ei, []).append(fi)

    pairs = []
    for ei in sorted(by_en.keys()):
        fis = sorted(set(by_en[ei]))
        fa_ranges = []
        g_start = g_prev = fis[0]
        for fi in fis[1:]:
            if fi - g_prev <= 1:
                g_prev = fi
            else:
                fa_ranges.append([fa_toks[g_start][1], fa_toks[g_prev][2]])
                g_start = g_prev = fi
        fa_ranges.append([fa_toks[g_start][1], fa_toks[g_prev][2]])
        pairs.append([[en_toks[ei][1], en_toks[ei][2]], fa_ranges])
    return pairs


def main():
    aligner = SentenceAligner(model="xlm-roberta-base", token_type="bpe", matching_methods="i")
    with open("scratch_db_pages.json", encoding="utf-8") as f:
        pages = json.load(f)

    hp_pages = [
        p
        for p in pages
        if p.get("bookSlug") == "harry-potter-and-the-philosophers-stone"
        and 1 <= int(p.get("pageNumber", 0)) <= 10
    ]

    out = {}
    for p in hp_pages:
        en_paras = [x.strip() for x in re.split(r"\n{2,}", p.get("english") or "") if x.strip()]
        fa_paras = [x.strip() for x in re.split(r"\n{2,}", p.get("farsi") or "") if x.strip()]
        if len(en_paras) != len(fa_paras):
            continue
        out[str(p["pageNumber"])] = [
            build_tier1_pairs(aligner, ep, fp) for ep, fp in zip(en_paras, fa_paras)
        ]

    with open("hp-tier1-alignments.json", "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False)
    print(f"Saved hp-tier1-alignments.json ({len(out)} pages)!")


if __name__ == "__main__":
    main()
