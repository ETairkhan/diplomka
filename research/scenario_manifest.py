"""Make reference texts and a wer.py manifest from lesson scenarios (research/scenarios/*.txt).

    python research/scenario_manifest.py en-1=research/recordings/english.mp3 ru-1=research/recordings/ru.mp3

Each argument is <scenario id>=<recording>. The reference is the scenario text without speaker labels,
headers and pause marks; `dialogue` is the scenario itself, evaluate.py takes the speakers from it. If the
speakers changed the words while recording, fix the reference by hand
(research/data/refs/<id>.txt) before trusting the numbers.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SCENARIOS = ROOT / "scenarios"
OUT = ROOT / "data"


def read_scenario(path: Path) -> tuple[str, str]:
    language, words = "", []
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line.startswith("# language:"):
            language = line.split(":", 1)[1].strip()
        elif line and not line.startswith("#") and not line.startswith("["):
            words.append(line.split(":", 1)[1].strip() if line[:2] in ("T:", "S:") else line)
    return language, " ".join(words)


def main(argv=None) -> int:
    pairs = [a.split("=", 1) for a in (argv if argv is not None else sys.argv[1:])]
    if not pairs:
        print(__doc__)
        return 2
    (OUT / "refs").mkdir(parents=True, exist_ok=True)
    manifest = []
    for scenario, audio in pairs:
        language, text = read_scenario(SCENARIOS / f"{scenario}.txt")
        ref = OUT / "refs" / f"{scenario}.txt"
        if not ref.exists():  # never overwrite a reference that was corrected by hand
            ref.write_text(text + "\n", encoding="utf-8")
        manifest.append({"id": scenario, "audio": str(Path(audio).resolve()), "reference": str(ref.resolve()),
                         "dialogue": str(SCENARIOS / f"{scenario}.txt"), "language": language})
    out = OUT / "manifest-lessons.json"
    out.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
