#!/usr/bin/env python3
"""Build reader content from text/vi/ → public/library.json + public/content/ + images."""

from __future__ import annotations

import json
import re
import shutil
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PROJECT = ROOT.parent
VI_DIR = PROJECT / "text" / "vi"
EN_DIR = PROJECT / "text"
IMAGES_DIR = PROJECT / "images"
INDEX_DIR = PROJECT / "images_index"
PUBLIC = ROOT / "public"
CONTENT = PUBLIC / "content"
IMAGES_OUT = PUBLIC / "images"

TITLE_RE = re.compile(
    r"^(?:#+\s*)?(Mở đầu|Chương\s*\d+|Ngoại\s+[Tt]ruyện|Giới thiệu)",
    re.I,
)
SORT_RE = re.compile(r"^(\d+)_")
PART_SUFFIX_RE = re.compile(r"\s*[-–]\s*Part\s+(\d+)\s*$", re.I)


@dataclass
class ImageHit:
    filename: str
    position_pct: float | None
    toc_section: str


def norm_title(text: str) -> str:
    text = PART_SUFFIX_RE.sub("", text)
    text = text.replace("—", "–").replace("-", "–")
    text = re.sub(r"\s+", " ", text.lower().strip())
    return text


def en_title_from_filename(filename: str) -> str:
    name = Path(filename).stem
    if "_" in name:
        name = name.split("_", 1)[1]
    return name.strip()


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
    return en_title_from_filename(filename)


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


def count_paragraphs(body: str) -> int:
    count = 0
    for line in body.splitlines():
        t = line.strip()
        if t and t not in {".", "。"}:
            count += 1
    return max(count, 1)


def parse_part_number(toc_section: str) -> int | None:
    match = PART_SUFFIX_RE.search(toc_section)
    return int(match.group(1)) if match else None


def parse_images_index(vol: str) -> list[ImageHit]:
    index_path = INDEX_DIR / f"{vol}.txt"
    if not index_path.exists():
        return []

    hits: list[ImageHit] = []
    for line in index_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("filename") or line.startswith("-"):
            continue
        parts = [p.strip() for p in line.split("|")]
        if len(parts) < 3:
            continue
        filename, pct_raw, toc_section = parts[0], parts[1], parts[2]
        if "cover" in toc_section.lower():
            continue
        if pct_raw == "N/A" or toc_section == "(not referenced in content)":
            continue
        hits.append(ImageHit(filename, float(pct_raw), toc_section))
    return hits


def resolve_image(images_vol_dir: Path, filename: str) -> Path | None:
    stem = Path(filename).stem
    ext = Path(filename).suffix
    ocr = images_vol_dir / f"{stem}_ocr_translated{ext}"
    base = images_vol_dir / filename
    if ocr.exists():
        return ocr
    if base.exists():
        return base
    return None


def copy_image(vol: str, source: Path, original_name: str) -> str:
    dest_dir = IMAGES_OUT / vol
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest = dest_dir / original_name
    shutil.copy2(source, dest)
    return f"images/{vol}/{original_name}"


def chapter_en_ranges(vol: str, filenames: list[str]) -> dict[str, tuple[float, float]]:
    en_vol = EN_DIR / vol
    lengths: list[tuple[str, int]] = []
    for fn in filenames:
        path = en_vol / fn
        length = len(path.read_text(encoding="utf-8")) if path.exists() else 0
        lengths.append((fn, length))

    total = sum(length for _, length in lengths) or 1
    ranges: dict[str, tuple[float, float]] = {}
    offset = 0
    for fn, length in lengths:
        start = (offset / total) * 100.0
        offset += length
        end = (offset / total) * 100.0
        ranges[fn] = (start, end)
    return ranges


def match_chapter_filename(toc_section: str, chapters: list[dict]) -> dict | None:
    key = norm_title(toc_section)
    if "illustration" in key:
        return chapters[0] if chapters else None

    for ch in chapters:
        en_key = norm_title(en_title_from_filename(ch["filename"]))
        if key == en_key or key.startswith(en_key) or en_key.startswith(key):
            return ch
    return None


def assign_images(vol: str, chapters: list[dict]) -> None:
    for ch in chapters:
        ch["images"] = []

    hits = parse_images_index(vol)
    if not hits:
        return

    filenames = [ch["filename"] for ch in chapters]
    ranges = chapter_en_ranges(vol, filenames)
    images_vol = IMAGES_DIR / vol

    for hit in hits:
        source = resolve_image(images_vol, hit.filename)
        if source is None:
            print(f"  WARN: missing image {vol}/{hit.filename}")
            continue

        ch = match_chapter_filename(hit.toc_section, chapters)
        if ch is None:
            print(f"  WARN: no chapter for {hit.filename} ({hit.toc_section})")
            continue

        src_url = copy_image(vol, source, hit.filename)
        img_meta: dict = {"src": src_url}

        part_num = parse_part_number(hit.toc_section)
        if part_num is not None:
            img_meta["afterPart"] = part_num
        elif "illustration" in norm_title(hit.toc_section):
            img_meta["placement"] = "start"
        elif hit.position_pct is not None:
            start, end = ranges.get(ch["filename"], (0.0, 100.0))
            if end <= start:
                local_pct = 0.5
            else:
                local_pct = (hit.position_pct - start) / (end - start)
            local_pct = max(0.0, min(1.0, local_pct))
            body_path = CONTENT / vol / f"{ch['sort']:02d}.txt"
            body = body_path.read_text(encoding="utf-8") if body_path.exists() else ""
            para_count = count_paragraphs(body)
            img_meta["afterParagraph"] = int(local_pct * para_count)

        ch["images"].append(img_meta)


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
        "images": [],
    }


def build() -> dict:
    if CONTENT.exists():
        shutil.rmtree(CONTENT)
    CONTENT.mkdir(parents=True, exist_ok=True)

    if IMAGES_OUT.exists():
        shutil.rmtree(IMAGES_OUT)

    volumes: list[dict] = []
    all_chapters: list[dict] = []
    image_count = 0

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
            assign_images(vol, chapters)
            image_count += sum(len(ch.get("images", [])) for ch in chapters)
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
    library["_image_count"] = image_count
    return library


def main() -> None:
    if not VI_DIR.is_dir():
        raise SystemExit(f"Missing source: {VI_DIR}")
    lib = build()
    print(f"Built {len(lib['chapters'])} chapters across {len(lib['volumes'])} volumes")
    print(f"Images: {lib['_image_count']}")
    print(f"→ {PUBLIC / 'library.json'}")


if __name__ == "__main__":
    main()
