"""Make a wer.py manifest from the public FLEURS test set (google/fleurs, CC BY 4.0).

FLEURS is read speech, not lessons, so it only checks the pipeline and compares models.
The baseline for NFR-5.1 is measured on real lesson recordings.

    python research/fleurs_manifest.py /path/to/fleurs/data/ru_ru ru --count 30

Writes audio, references and manifest-fleurs-<lang>.json into research/data/ (ignored by Git).
"""
from __future__ import annotations

import argparse
import json
import tarfile
from pathlib import Path

OUT = Path(__file__).resolve().parent / "data"


def main(argv=None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path, help="FLEURS language folder with test.tsv and audio/test.tar.gz")
    parser.add_argument("language", choices=["en", "ru"])
    parser.add_argument("--count", type=int, default=30)
    args = parser.parse_args(argv)

    rows, seen = [], set()
    for line in (args.folder / "test.tsv").read_text(encoding="utf-8").splitlines():
        cols = line.split("\t")
        if cols[0] in seen:                       # several speakers read the same sentence: take one of each
            continue
        seen.add(cols[0])
        rows.append((cols[1], cols[2]))
        if len(rows) == args.count:
            break

    target = OUT / f"fleurs-{args.language}"
    target.mkdir(parents=True, exist_ok=True)
    wanted = {f"test/{name}" for name, _ in rows}
    with tarfile.open(args.folder / "audio" / "test.tar.gz") as tar:
        for member in tar:
            if member.name in wanted and member.isfile():
                (target / Path(member.name).name).write_bytes(tar.extractfile(member).read())

    manifest = []
    for name, text in rows:
        stem = Path(name).stem
        (target / f"{stem}.txt").write_text(text, encoding="utf-8")
        manifest.append({"id": f"fleurs-{args.language}-{stem}", "language": args.language,
                         "audio": str(target / name), "reference": str(target / f"{stem}.txt")})
    path = OUT / f"manifest-fleurs-{args.language}.json"
    path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
