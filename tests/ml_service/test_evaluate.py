import json
import random
import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "research"))

import der  # noqa: E402
import evaluate  # noqa: E402
from wer import normalize, word_errors  # noqa: E402


def turn(speaker, start, end):
    return {"speaker": speaker, "start_ms": start, "end_ms": end}


REFERENCE = [turn("T", 0, 10000), turn("S", 10000, 20000)]


def test_der_known_answer():
    # 1 s missed at the start, 2 s of the student given to the teacher, 1 s of speech after the end: 4 of 20 s
    hypothesis = [turn("B", 1000, 12000), turn("A", 12000, 21000)]
    blocks = der.errors(REFERENCE, hypothesis, collar_ms=0)
    assert {k: sum(b[k] for b in blocks) for k in blocks[0]} == {
        "speech": 20000, "missed": 1000, "false_alarm": 1000, "confusion": 2000,
    }
    assert der.der(blocks) == 0.2
    assert [b["confusion"] for b in blocks] == [0, 2000]


def test_der_simple_cases():
    assert der.der(der.errors(REFERENCE, [turn("x", 0, 10000), turn("y", 10000, 20000)])) == 0
    assert der.der(der.errors(REFERENCE, [turn("x", 0, 20000)], collar_ms=0)) == 0.5         # one speaker for all
    assert der.der(der.errors(REFERENCE, [], collar_ms=0)) == 1
    overlap = [turn("T", 0, 10000), turn("S", 5000, 10000)]
    assert der.der(der.errors(overlap, [turn("x", 0, 10000)], collar_ms=0)) == pytest.approx(1 / 3)


def test_collar_ignores_small_shifts_of_the_border():
    shifted = [turn("x", 0, 10100), turn("y", 10100, 20000)]
    assert der.der(der.errors(REFERENCE, shifted, collar_ms=0)) == pytest.approx(0.005)
    assert der.der(der.errors(REFERENCE, shifted, collar_ms=250)) == 0


@pytest.mark.parametrize("collar_ms", [0, 250])
def test_der_is_the_same_as_in_pyannote_metrics(collar_ms):
    core, metrics = pytest.importorskip("pyannote.core"), pytest.importorskip("pyannote.metrics.diarization")
    rng = random.Random(1)

    def annotation(turns):
        result = core.Annotation()
        for i, t in enumerate(turns):
            result[core.Segment(t["start_ms"] / 1000, t["end_ms"] / 1000), i] = t["speaker"]
        return result.support()

    for _ in range(20):
        turns = []
        for names in ("TS", "AB"):
            starts = [rng.randrange(0, 60000) for _ in range(12)]
            turns.append([turn(rng.choice(names), s, s + rng.randrange(300, 9000)) for s in starts])
        ref, hyp = ([{"speaker": lab, "start_ms": round(s.start * 1000), "end_ms": round(s.end * 1000)}
                     for s, _, lab in annotation(t).itertracks(yield_label=True)] for t in turns)
        metric = metrics.DiarizationErrorRate(collar=collar_ms / 1000)
        whole = core.Timeline([core.Segment(0, 70)])
        assert der.der(der.errors(ref, hyp, collar_ms)) == pytest.approx(
            metric(annotation(ref), annotation(hyp), uem=whole), abs=1e-3)


def test_rttm(tmp_path):
    der.write_rttm(tmp_path / "a.rttm", REFERENCE, "a")
    assert der.read_rttm(tmp_path / "a.rttm") == REFERENCE


def test_reference_from_dialogue(tmp_path):
    text = "# id: x\nT: Что такое сумма?\n[пауза]\nS: Это итог.\nT: Верно!\n"
    (tmp_path / "d.txt").write_text(text, encoding="utf-8")
    dialogue = der.read_dialogue(tmp_path / "d.txt")
    sound = np.zeros(8 * 16000)
    for start, end in [(0.1, 0.6), (2.0, 2.5), (5.0, 5.6), (7.0, 7.5)]:      # the last one is noise
        sound[int(start * 16000):int(end * 16000)] = np.sin(np.arange(round((end - start) * 16000)) / 5)
    # Whisper stretches words over the silence: "сумма?" to 3.4 s and "это" from 3.4 s
    words = [{"text": t, "start_ms": a, "end_ms": b} for t, a, b in [
        ("Что", 0, 300), ("такое", 300, 900), ("сумма?", 900, 3400), ("это", 3400, 5200), ("итог.", 5200, 5600)]]
    turns, lost = der.turns_from_dialogue(dialogue, words, normalize, sound)
    assert turns == [turn("T", 100, 600), turn("T", 2000, 2500), turn("S", 5000, 5600)]
    assert lost == 1


def test_sentence_errors_add_up_to_wer():
    assert evaluate.sentence_errors("Один два. Три четыре!", "один 2 пять четыре") == [[0, 2], [1, 2]]
    rng = random.Random(2)
    for _ in range(50):
        ref = " ".join(rng.choice(["a", "b", "c", "d."]) for _ in range(rng.randrange(1, 15)))
        hyp = " ".join(rng.choice("abcd") for _ in range(rng.randrange(0, 15)))
        parts = evaluate.sentence_errors(ref, hyp)
        assert (sum(e for e, _ in parts), sum(n for _, n in parts)) == word_errors(ref, hyp)


def test_bootstrap_and_share():
    assert evaluate.bootstrap([(1, 10)] * 8) == (0.1, 0.1)
    low, high = evaluate.bootstrap([(rng_e, 1) for rng_e in [0, 1] * 50])
    assert 0.38 < low < 0.43 and 0.57 < high < 0.62                    # theory: 0.5 +- 1.96 * 0.05
    low, high = evaluate.share_interval(3, 3)
    assert round(low, 2) == 0.44 and high == 1


def row(i, errors, **more):
    return {"id": f"r{i}", "language": "ru", "audio_seconds": 60, "processing_seconds": 30,
            "wer": [[errors, 100]], **more}


def test_table_compares_with_limits(tmp_path, capsys):
    blocks = der.errors(REFERENCE, [turn("x", 0, 20000)])
    spoken = {"der": blocks, "der_pyannote": blocks, "teacher": True, "times": "exact", "replies_without_time": 0}
    text = evaluate.markdown([row(1, 10, **spoken)])
    assert "10.0 % (10.0-10.0\\*), ok | 20 % |" in text and "**above**" in text
    assert "1 of 1" in text and "too few recordings" in text and "Fewer than 5" in text

    assert "Preliminary" not in text
    assert "preliminary: **above**" in evaluate.markdown([row(1, 10, **{**spoken, "times": "approximate"})])

    many = [row(i, 30) for i in range(5)]
    text = evaluate.markdown(many)
    assert "30.0 % (30.0-30.0), **above**" in text and "no reference" in text and "Fewer" not in text

    (tmp_path / "e.json").write_text(json.dumps({"versions": {"date": "x"}, "rows": many}))
    assert evaluate.main(["--from", str(tmp_path / "e.json")]) == 0
    assert "| Russian | 5 |" in capsys.readouterr().out


def test_teacher():
    transcript = {"speakers": [{"label": "A", "role": "teacher"}, {"label": "B", "role": "student"}],
                  "segments": [turn("A", 0, 9000), turn("B", 9000, 20000)]}
    assert evaluate.teacher_is_right(REFERENCE, transcript)
    transcript["speakers"][0]["role"], transcript["speakers"][1]["role"] = "student", "teacher"
    assert not evaluate.teacher_is_right(REFERENCE, transcript)
