import pytest

from ml.language import SAMPLE_RATE, WINDOW_SECONDS, detect, join, main_language, settle


def piece(start, end, language, probability=0.95):
    """Times in seconds."""
    return {"start": int(start * SAMPLE_RATE), "end": int(end * SAMPLE_RATE),
            "language": language, "probability": probability}


class Detector:
    def __init__(self, probabilities):
        self.probabilities = probabilities

    def detect_language(self, samples):
        return self.probabilities[0][0], self.probabilities[0][1], self.probabilities


def test_only_english_and_russian_are_compared():
    assert detect(Detector([("uk", 0.6), ("ru", 0.3), ("en", 0.1)]), None) == ("ru", 0.3)


def test_short_piece_takes_the_language_of_the_nearest_clear_one():
    pieces = [piece(0, 3, "en"), piece(5, 5.5, "en", 0.4), piece(5.7, 8, "ru")]
    assert [p["language"] for p in settle(pieces)] == ["en", "ru", "ru"]


def test_unclear_long_piece_takes_the_language_of_the_nearest_clear_one():
    pieces = [piece(0, 3, "ru"), piece(3.2, 6, "en", 0.46), piece(8, 10, "en")]
    assert [p["language"] for p in settle(pieces)] == ["ru", "ru", "en"]


@pytest.mark.parametrize(
    ("start", "probability", "language"),
    [
        (3.6, 0.85, "en"),       # a separate reply: "Already."
        (3.6, 0.7, "ru"),        # separate, but not sure
        (3.1, 0.95, "ru"),       # sure, but it is a word inside a Russian phrase: "Has с he, she и it"
    ],
)
def test_short_piece_keeps_its_language_only_when_sure_and_alone(start, probability, language):
    pieces = [piece(0, 3, "ru"), piece(start, start + 0.5, "en", probability), piece(4.6, 8, "ru")]
    assert settle(pieces)[1]["language"] == language


def test_short_piece_does_not_pass_its_language_on():
    pieces = [piece(0, 3, "en"), piece(9, 11, "en", 0.4), piece(11.5, 12, "ru", 0.99)]
    assert [p["language"] for p in settle(pieces)] == ["en", "en", "ru"]


def test_last_short_piece_can_be_alone():
    assert settle([piece(0, 3, "ru"), piece(4, 4.5, "en", 0.9)])[1]["language"] == "en"


def test_nothing_changes_without_clear_pieces():
    pieces = [piece(0, 0.5, "en", 0.3), piece(1, 1.5, "ru", 0.4)]
    assert settle(pieces) == pieces


def test_neighbours_of_one_language_are_joined():
    groups = join([piece(0, 2, "ru"), piece(3, 5, "ru"), piece(6, 7, "en"), piece(8, 9, "ru")])
    assert [(g["start"] / SAMPLE_RATE, g["end"] / SAMPLE_RATE, g["language"]) for g in groups] == [
        (0, 5, "ru"), (6, 7, "en"), (8, 9, "ru"),
    ]


def test_speech_is_not_joined_across_long_silence():
    groups = join([piece(0, 2, "ru"), piece(7, 9, "ru"), piece(14.1, 16, "ru")])
    assert [(g["start"] / SAMPLE_RATE, g["end"] / SAMPLE_RATE) for g in groups] == [(0, 9), (14.1, 16)]


def test_group_is_not_longer_than_one_window():
    groups = join([piece(i * 10, i * 10 + 9, "en") for i in range(6)])
    assert len(groups) > 1
    assert all(g["end"] - g["start"] <= WINDOW_SECONDS * SAMPLE_RATE for g in groups)


def test_main_language_has_the_most_speech():
    assert main_language([piece(0, 2, "en"), piece(3, 9, "ru"), piece(9, 11, "en")]) == "ru"
    assert main_language([]) is None
