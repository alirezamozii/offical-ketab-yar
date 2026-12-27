#!/usr/bin/env python3
"""
Download & build Bookzi's real offline SQLite dictionary database.

Sources (100% free, open-source, MIT/WordNet-based):
  1. shahabahreini/English-Persian-Dictionary v3.1.0 (`English-Persian.v3.1.tsv`)
     - ~164,524 English->Persian entries across 42 subject sections
     - ~31,189 indexed inflected forms (walked -> walk, children -> child, ...)
     - Clean RTL reading order, rewritten core senses, MIT license
  2. wordset/wordset-dictionary (27 JSON files: a-z + misc)
     - Princeton WordNet-derived human-curated English definitions,
       parts of speech, example sentences, and synonyms
  3. open-dict-data/ipa-dict (`en_US.txt`)
     - ~125k+ American English IPA transcriptions
  4. hermitdave/FrequencyWords (`2018/en/en_50k.txt`)
     - Top 50,000 modern spoken English corpus frequency ranks

Output:
  data/dictionary/bookzi-offline.db (single portable indexed SQLite file)
"""

from __future__ import annotations

import concurrent.futures
import json
import os
import re
import sqlite3
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data" / "dictionary"
CACHE_DIR = DATA_DIR / "sources"
DB_PATH = DATA_DIR / "bookzi-offline.db"

EN_FA_URLS = [
    "https://github.com/shahabahreini/English-Persian-Dictionary/releases/download/v3.1.0/English-Persian.v3.1.tsv",
    "https://raw.githubusercontent.com/shahabahreini/English-Persian-Dictionary/main/data/English-Persian.v3.1.tsv",
]

WORDSET_KEYS = list("abcdefghijklmnopqrstuvwxyz") + ["misc"]
WORDSET_BASE = "https://raw.githubusercontent.com/wordset/wordset-dictionary/master/data"

IPA_URL = "https://raw.githubusercontent.com/open-dict-data/ipa-dict/master/data/en_US.txt"
FREQ_URL = "https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/en/en_50k.txt"

HEADERS = {"User-Agent": "Bookzi-Offline-Dict-Builder/1.0"}


def download_file(url: str, dest: Path, timeout: int = 45) -> bool:
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        if resp.status != 200:
            raise RuntimeError(f"HTTP {resp.status} for {url}")
        tmp = dest.with_suffix(dest.suffix + ".part")
        with open(tmp, "wb") as f:
            while True:
                chunk = resp.read(1024 * 256)
                if not chunk:
                    break
                f.write(chunk)
        tmp.replace(dest)
    return True


def fetch_en_fa_tsv(force: bool = False) -> Path:
    dest = CACHE_DIR / "English-Persian.v3.1.tsv"
    if dest.exists() and dest.stat().st_size > 10_000_000 and not force:
        print(f"[en-fa] Using cached {dest} ({dest.stat().st_size / 1024 / 1024:.2f} MB)")
        return dest

    last_err: Exception | None = None
    for url in EN_FA_URLS:
        try:
            print(f"[en-fa] Downloading {url} ...")
            t0 = time.time()
            download_file(url, dest, timeout=90)
            mb = dest.stat().st_size / 1024 / 1024
            print(f"[en-fa] Downloaded {mb:.2f} MB in {time.time() - t0:.1f}s")
            return dest
        except Exception as exc:
            last_err = exc
            print(f"[en-fa] Failed {url}: {exc}", file=sys.stderr)
    raise RuntimeError(f"Failed to download English-Persian v3.1 TSV: {last_err}")


def fetch_wordset_shard(key: str, force: bool = False) -> Path:
    dest = CACHE_DIR / "wordset" / f"{key}.json"
    if dest.exists() and dest.stat().st_size > 100 and not force:
        return dest
    url = f"{WORDSET_BASE}/{key}.json"
    download_file(url, dest, timeout=60)
    return dest


def fetch_all_wordset(force: bool = False) -> list[Path]:
    print(f"[en-en] Downloading {len(WORDSET_KEYS)} Wordset (WordNet) JSON shards...")
    t0 = time.time()
    paths: list[Path] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        futures = {pool.submit(fetch_wordset_shard, k, force): k for k in WORDSET_KEYS}
        done = 0
        for fut in concurrent.futures.as_completed(futures):
            k = futures[fut]
            try:
                p = fut.result()
                paths.append(p)
                done += 1
            except Exception as exc:
                print(f"[en-en] Failed shard {k}: {exc}", file=sys.stderr)
                raise
    total_mb = sum(p.stat().st_size for p in paths) / 1024 / 1024
    print(f"[en-en] Ready: {len(paths)} shards ({total_mb:.2f} MB) in {time.time() - t0:.1f}s")
    return sorted(paths)


def fetch_ipa_txt(force: bool = False) -> Path | None:
    dest = CACHE_DIR / "en_US.txt"
    if dest.exists() and dest.stat().st_size > 1_000_000 and not force:
        print(f"[ipa] Using cached {dest} ({dest.stat().st_size / 1024 / 1024:.2f} MB)")
        return dest
    try:
        print(f"[ipa] Downloading {IPA_URL} ...")
        t0 = time.time()
        download_file(IPA_URL, dest, timeout=60)
        mb = dest.stat().st_size / 1024 / 1024
        print(f"[ipa] Downloaded {mb:.2f} MB in {time.time() - t0:.1f}s")
        return dest
    except Exception as exc:
        print(f"[ipa] Warning: failed to download IPA dict: {exc}", file=sys.stderr)
        return None


def fetch_freq_txt(force: bool = False) -> Path | None:
    dest = CACHE_DIR / "en_50k.txt"
    if dest.exists() and dest.stat().st_size > 200_000 and not force:
        print(f"[freq] Using cached {dest} ({dest.stat().st_size / 1024:.0f} KB)")
        return dest
    try:
        print(f"[freq] Downloading {FREQ_URL} ...")
        t0 = time.time()
        download_file(FREQ_URL, dest, timeout=60)
        kb = dest.stat().st_size / 1024
        print(f"[freq] Downloaded {kb:.0f} KB in {time.time() - t0:.1f}s")
        return dest
    except Exception as exc:
        print(f"[freq] Warning: failed to download frequency list: {exc}", file=sys.stderr)
        return None


def normalize_key(word: str) -> str:
    return re.sub(r"\s+", " ", word.strip()).lower()


def split_alternate_forms(raw: str) -> list[str]:
    if not raw or not raw.strip():
        return []
    # alternate_forms in v3.1 TSV can be separated by |, ;, or ,
    parts = re.split(r"[|;،,]+", raw)
    out: list[str] = []
    seen: set[str] = set()
    for p in parts:
        cleaned = re.sub(r"\s+", " ", p.strip())
        if not cleaned:
            continue
        k = cleaned.lower()
        if k not in seen:
            seen.add(k)
            out.append(k)
    return out


def build_sqlite(
    en_fa_tsv: Path,
    wordset_paths: list[Path],
    ipa_txt: Path | None,
    freq_txt: Path | None,
    out_db: Path,
) -> None:
    out_db.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix="bookzi-dict-", suffix=".db", dir=str(out_db.parent))
    os.close(fd)
    tmp_db = Path(tmp_name)

    conn = sqlite3.connect(str(tmp_db))
    conn.execute("PRAGMA synchronous = OFF")
    conn.execute("PRAGMA journal_mode = MEMORY")
    conn.execute("PRAGMA temp_store = MEMORY")
    conn.execute("PRAGMA cache_size = -65536")

    conn.executescript(
        """
        CREATE TABLE en_fa (
            headword TEXT PRIMARY KEY,
            display_word TEXT NOT NULL,
            definition TEXT NOT NULL,
            sections TEXT,
            status TEXT
        );

        CREATE TABLE en_fa_forms (
            form TEXT PRIMARY KEY,
            headword TEXT NOT NULL
        );

        CREATE INDEX idx_en_fa_forms_headword ON en_fa_forms(headword);

        CREATE TABLE en_en (
            word TEXT PRIMARY KEY,
            display_word TEXT NOT NULL,
            meanings_json TEXT NOT NULL
        );

        CREATE TABLE ipa (
            word TEXT PRIMARY KEY,
            phonetic TEXT NOT NULL
        );

        CREATE TABLE freq (
            word TEXT PRIMARY KEY,
            rank INTEGER NOT NULL
        );

        CREATE TABLE meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        """
    )

    # 1. Import shahabahreini English-Persian v3.1 TSV
    t0 = time.time()
    en_fa_rows = 0
    form_rows = 0
    seen_headwords: set[str] = set()
    en_fa_batch: list[tuple[str, str, str, str, str]] = []
    forms_batch: list[tuple[str, str]] = []

    with open(en_fa_tsv, "r", encoding="utf-8-sig") as f:
        header_line = f.readline()  # headword\tdefinition\tsections\tstatus\talternate_forms
        if "headword" not in header_line.lower():
            f.seek(0)
        for line in f:
            line = line.rstrip("\r\n")
            if not line:
                continue
            cols = line.split("\t")
            if len(cols) < 2:
                continue
            display_word = cols[0].strip()
            definition = cols[1].strip()
            if not display_word or not definition:
                continue
            sections = cols[2].strip() if len(cols) > 2 else ""
            status = cols[3].strip() if len(cols) > 3 else ""
            alt_forms = cols[4].strip() if len(cols) > 4 else ""

            key = normalize_key(display_word)
            if not key:
                continue

            if key in seen_headwords:
                # Merge duplicate casing variants safely
                continue
            seen_headwords.add(key)
            en_fa_batch.append((key, display_word, definition, sections, status))
            en_fa_rows += 1

            for form in split_alternate_forms(alt_forms):
                if form != key:
                    forms_batch.append((form, key))
                    form_rows += 1

            if len(en_fa_batch) >= 10_000:
                conn.executemany(
                    "INSERT OR IGNORE INTO en_fa (headword, display_word, definition, sections, status) VALUES (?, ?, ?, ?, ?)",
                    en_fa_batch,
                )
                en_fa_batch.clear()
            if len(forms_batch) >= 10_000:
                conn.executemany(
                    "INSERT OR IGNORE INTO en_fa_forms (form, headword) VALUES (?, ?)",
                    forms_batch,
                )
                forms_batch.clear()

    if en_fa_batch:
        conn.executemany(
            "INSERT OR IGNORE INTO en_fa (headword, display_word, definition, sections, status) VALUES (?, ?, ?, ?, ?)",
            en_fa_batch,
        )
    if forms_batch:
        conn.executemany(
            "INSERT OR IGNORE INTO en_fa_forms (form, headword) VALUES (?, ?)",
            forms_batch,
        )
    conn.commit()
    actual_en_fa = conn.execute("SELECT COUNT(*) FROM en_fa").fetchone()[0]
    actual_forms = conn.execute("SELECT COUNT(*) FROM en_fa_forms").fetchone()[0]
    print(
        f"[en-fa] Indexed {actual_en_fa:,} entries + {actual_forms:,} inflected forms in {time.time() - t0:.1f}s"
    )

    # 2. Import wordset/wordset-dictionary (WordNet-based English definitions)
    t1 = time.time()
    en_en_batch: list[tuple[str, str, str]] = []
    for p in wordset_paths:
        with open(p, "r", encoding="utf-8") as f:
            data = json.load(f)
        if not isinstance(data, dict):
            continue
        for _, entry in data.items():
            if not isinstance(entry, dict):
                continue
            word = str(entry.get("word") or "").strip()
            meanings = entry.get("meanings")
            if not word or not isinstance(meanings, list) or not meanings:
                continue
            compact_meanings = []
            for m in meanings[:10]:
                if not isinstance(m, dict):
                    continue
                d = str(m.get("def") or "").strip()
                if not d:
                    continue
                item: dict[str, object] = {
                    "pos": str(m.get("speech_part") or "").strip(),
                    "def": d,
                }
                ex = m.get("example")
                if isinstance(ex, str) and ex.strip():
                    item["ex"] = ex.strip()
                syns = m.get("synonyms")
                if isinstance(syns, list):
                    clean_syns = [str(s).strip() for s in syns if isinstance(s, str) and s.strip()]
                    if clean_syns:
                        item["syn"] = clean_syns[:8]
                compact_meanings.append(item)
            if not compact_meanings:
                continue
            key = normalize_key(word)
            en_en_batch.append(
                (key, word, json.dumps(compact_meanings, ensure_ascii=False, separators=(",", ":")))
            )
            if len(en_en_batch) >= 10_000:
                conn.executemany(
                    "INSERT OR IGNORE INTO en_en (word, display_word, meanings_json) VALUES (?, ?, ?)",
                    en_en_batch,
                )
                en_en_batch.clear()

    if en_en_batch:
        conn.executemany(
            "INSERT OR IGNORE INTO en_en (word, display_word, meanings_json) VALUES (?, ?, ?)",
            en_en_batch,
        )
    conn.commit()
    actual_en_en = conn.execute("SELECT COUNT(*) FROM en_en").fetchone()[0]
    print(f"[en-en] Indexed {actual_en_en:,} English entries in {time.time() - t1:.1f}s")

    # 3. Import open-dict-data/ipa-dict (American English IPA transcriptions)
    actual_ipa = 0
    if ipa_txt and ipa_txt.exists():
        t2 = time.time()
        ipa_batch: list[tuple[str, str]] = []
        with open(ipa_txt, "r", encoding="utf-8-sig") as f:
            for line in f:
                line = line.strip()
                if not line or "\t" not in line:
                    continue
                word_part, ipa_part = line.split("\t", 1)
                key = normalize_key(word_part)
                if not key:
                    continue
                first_ipa = ipa_part.split(",", 1)[0].strip()
                if not first_ipa:
                    continue
                if not (first_ipa.startswith("/") and first_ipa.endswith("/")):
                    first_ipa = f"/{first_ipa.strip('/')}/"
                ipa_batch.append((key, first_ipa))
                if len(ipa_batch) >= 20_000:
                    conn.executemany(
                        "INSERT OR IGNORE INTO ipa (word, phonetic) VALUES (?, ?)",
                        ipa_batch,
                    )
                    ipa_batch.clear()
        if ipa_batch:
            conn.executemany(
                "INSERT OR IGNORE INTO ipa (word, phonetic) VALUES (?, ?)",
                ipa_batch,
            )
        conn.commit()
        actual_ipa = conn.execute("SELECT COUNT(*) FROM ipa").fetchone()[0]
        print(f"[ipa] Indexed {actual_ipa:,} IPA entries in {time.time() - t2:.1f}s")

    # 4. Import hermitdave/FrequencyWords (2018 spoken English 50k corpus ranks)
    actual_freq = 0
    if freq_txt and freq_txt.exists():
        t3 = time.time()
        freq_batch: list[tuple[str, int]] = []
        rank = 0
        with open(freq_txt, "r", encoding="utf-8-sig") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                parts = line.split()
                if not parts:
                    continue
                key = normalize_key(parts[0])
                if not key:
                    continue
                rank += 1
                freq_batch.append((key, rank))
                if len(freq_batch) >= 20_000:
                    conn.executemany(
                        "INSERT OR IGNORE INTO freq (word, rank) VALUES (?, ?)",
                        freq_batch,
                    )
                    freq_batch.clear()
        if freq_batch:
            conn.executemany(
                "INSERT OR IGNORE INTO freq (word, rank) VALUES (?, ?)",
                freq_batch,
            )
        conn.commit()
        actual_freq = conn.execute("SELECT COUNT(*) FROM freq").fetchone()[0]
        print(f"[freq] Indexed {actual_freq:,} frequency ranks in {time.time() - t3:.1f}s")

    # 5. Metadata & optimize for fast read-only single-file serving
    meta_rows = [
        ("en_fa_source", "shahabahreini/English-Persian-Dictionary v3.1.0 (MIT)"),
        ("en_fa_count", str(actual_en_fa)),
        ("en_fa_forms_count", str(actual_forms)),
        ("en_en_source", "wordset/wordset-dictionary (WordNet-derived)"),
        ("en_en_count", str(actual_en_en)),
        ("ipa_source", "open-dict-data/ipa-dict (en_US)"),
        ("ipa_count", str(actual_ipa)),
        ("freq_source", "hermitdave/FrequencyWords (2018 en_50k)"),
        ("freq_count", str(actual_freq)),
        ("built_at", time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())),
        ("schema_version", "2"),
    ]
    conn.executemany("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", meta_rows)
    conn.commit()

    print("[sqlite] Optimizing (ANALYZE + VACUUM)...")
    conn.execute("ANALYZE")
    conn.execute("PRAGMA journal_mode = DELETE")
    conn.execute("VACUUM")
    conn.close()

    tmp_db.replace(out_db)
    size_mb = out_db.stat().st_size / 1024 / 1024
    print(f"[done] Built {out_db} ({size_mb:.2f} MB)")


def main() -> int:
    force = "--force" in sys.argv
    keep_sources = "--keep-sources" in sys.argv
    try:
        en_fa_tsv = fetch_en_fa_tsv(force=force)
        wordset_paths = fetch_all_wordset(force=force)
        ipa_txt = fetch_ipa_txt(force=force)
        freq_txt = fetch_freq_txt(force=force)
        build_sqlite(en_fa_tsv, wordset_paths, ipa_txt, freq_txt, DB_PATH)
        if not keep_sources and CACHE_DIR.exists():
            # Keep disk tidy after compiling the single SQLite DB
            import shutil
            shutil.rmtree(CACHE_DIR, ignore_errors=True)
            print("[cleanup] Removed raw downloaded source cache (SQLite DB is self-contained).")
        return 0
    except Exception as exc:
        print(f"[error] {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
