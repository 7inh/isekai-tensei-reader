#!/usr/bin/env python3
"""Build reader content from text/vi/ → public/library.json + public/content/."""

from __future__ import annotations

import json
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PROJECT = ROOT.parent
VI_DIR = PROJECT / "text" / "vi"
PUBLIC = ROOT / "public"
CONTENT = PUBLIC / "content"

TITLE_RE = re.compile(
    r"^(?:#+\s*)?(Mở đầu|Chương\s*\d+|Ngoại\s+[Tt]ruyện|Giới thiệu)",
    re.I,
)
SORT_RE = re.compile(r"^(\d+)_")
SLUG_RE = re.compile(r"[^a-z0-9]+")


def slugify(text: str) -> str:
    s = text.lower().strip()
    s = SLUG_RE.sub("-", s)
    return s.strip("-")[:80] or "chapter"


def detect_kind(filename: str, title: str) -> str:
    lower = f"{filename} {title}".lower()
    if "prologue" in lower or title.lower().startswith("mở đầu"):
        return "prologue"
    if "side story" in lower or "ngoại truyện" in title.lower():
        return "side"
    if "character introduction" in lower or "giới thiệu" in title.lower():
        return "intro"
    return "chapter"


def title_from_filename(filename: str) -> str:
    name = Path(filename).stem
    if "_" in name:
        name = name.split("_", 1)[1]
    return name.replace("–", "–").strip()


def extract_title(text: str, filename: str) -> str:
    for line in text.splitlines():
        stripped = line.strip().lstrip("#").strip()
        if stripped and stripped not in {".", "。"}:
            if TITLE_RE.match(stripped):
                return stripped
            break
    return title_from_filename(filename)


def strip_title_body(text: str) -> str:
    lines = text.splitlines()
    out: list[str] = []
    skipped_title = False
    for line in lines:
        stripped = line.strip().lstrip("#").strip()
        if not skipped_title:
            if stripped and stripped not in {".", "。"}:
                if TITLE_RE.match(stripped):
                    skipped_title = True
                    continue
                skipped_title = True
        out.append(line)
    return "\n".join(out).strip()


def build_entry(vol: str, filepath: Path) -> dict:
    text = filepath.read_text(encoding="utf-8")
    filename = filepath.name
    sort_match = SORT_RE.match(filename)
    sort_num = int(sort_match.group(1)) if sort_match else 0
    title = extract_title(text, filename)
    kind = detect_kind(filename, title)
    vol_num = vol.replace("vol", "")
    slug = f"{sort_num:02d}"
    chapter_id = f"{vol}-ch{sort_num:02d}"
    rel_path = f"content/{vol}/{slug}.txt"

    body = strip_title_body(text)
    out_file = CONTENT / vol / f"{slug}.txt"
    out_file.parent.mkdir(parents=True, exist_ok=True)
    out_file.write_text(body + "\n", encoding="utf-8")

    return {
        "id": chapter_id,
        "vol": vol,
        "volLabel": f"Tập {int(vol_num)}",
        "sort": sort_num,
        "title": title,
        "kind": kind,
        "path": rel_path,
        "filename": filename,
    }


def build() -> dict:
    if CONTENT.exists():
        shutil.rmtree(CONTENT)
    CONTENT.mkdir(parents=True, exist_ok=True)

    volumes: list[dict] = []
    all_chapters: list[dict] = []

    for vol_dir in sorted(VI_DIR.glob("vol*")):
        if not vol_dir.is_dir():
            continue
        vol = vol_dir.name
        chapters: list[dict] = []
        for txt in sorted(vol_dir.glob("*.txt")):
            entry = build_entry(vol, txt)
            chapters.append(entry)
            all_chapters.append(entry)

        if chapters:
            vol_num = vol.replace("vol", "")
            volumes.append({
                "id": vol,
                "label": f"Tập {int(vol_num)}",
                "chapterCount": len(chapters),
            })

    library = {
        "title": "Isekai Tensei Soudouki",
        "subtitle": "Bản dịch tiếng Việt",
        "volumes": volumes,
        "chapters": all_chapters,
    }

    PUBLIC.mkdir(parents=True, exist_ok=True)
    (PUBLIC / "library.json").write_text(
        json.dumps(library, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return library


def main() -> None:
    if not VI_DIR.is_dir():
        raise SystemExit(f"Missing source: {VI_DIR}")
    lib = build()
    print(f"Built {len(lib['chapters'])} chapters across {len(lib['volumes'])} volumes")
    print(f"→ {PUBLIC / 'library.json'}")


if __name__ == "__main__":
    main()
