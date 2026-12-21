import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location("wer", Path(__file__).resolve().parents[2] / "research" / "wer.py")
wer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(wer)


def test_normalize_ignores_case_punctuation_and_yo():
    assert wer.normalize("Ещё раз: Дискриминант!") == "еще раз дискриминант"


def test_word_errors_counts_substitution_deletion_insertion():
    assert wer.word_errors("a b c d", "a x c d") == (1, 4)
    assert wer.word_errors("a b c d", "a c d") == (1, 4)
    assert wer.word_errors("a b c d", "a b c d e") == (1, 4)
    assert wer.word_errors("Привет, мир.", "привет мир") == (0, 2)


def test_summary_weights_by_words():
    rows = [
        {"model": "m", "language": "ru", "errors": 1, "words": 10, "audio_seconds": 10, "processing_seconds": 5},
        {"model": "m", "language": "ru", "errors": 9, "words": 90, "audio_seconds": 50, "processing_seconds": 25},
    ]
    (line,) = wer.summary(rows)
    assert line["wer"] == 0.1 and line["rtf"] == 0.5 and line["files"] == 2
    assert "| m | ru | 2 |" in wer.markdown([line])


def test_normalize_writes_small_numbers_as_digits():
    assert wer.normalize("Ten sentences, пять примеров") == "10 sentences 5 примеров"
    assert wer.normalize("10 sentences, 5 примеров") == "10 sentences 5 примеров"
