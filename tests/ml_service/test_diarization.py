import numpy as np

from ml.contracts import TranscriptPayload
from ml.diarization import (
    build_transcript,
    find_pauses,
    find_teacher,
    format_transcript,
    group_segments,
    is_question,
    mark_replies,
    merge_speakers,
    pause_threshold_ms,
    refine_by_voice,
    smooth_by_sentence,
    split_sentences,
)


def w(text, start, end, p=0.9):
    return {"text": text, "start_ms": start, "end_ms": end, "probability": p}


TURNS = [
    {"speaker": "SPEAKER_00", "start_ms": 0, "end_ms": 4000},
    {"speaker": "SPEAKER_01", "start_ms": 10000, "end_ms": 12000},
    {"speaker": "SPEAKER_00", "start_ms": 12500, "end_ms": 16000},
]

ASR = {
    "language": "en",
    "duration_ms": 16000,
    "segments": [
        {"start_ms": 0, "end_ms": 3800, "text": "Today, quadratic equations. What is the discriminant?",
         "words": [w("Today,", 0, 400), w("quadratic", 400, 1000), w("equations.", 1000, 1700),
                   w("What", 2000, 2200), w("is", 2200, 2400), w("the", 2400, 2500), w("discriminant?", 2500, 3800)]},
        {"start_ms": 10000, "end_ms": 11900, "text": "b squared minus 4ac.",
         "words": [w("b", 10000, 10200), w("squared", 10200, 10700),
                   w("minus", 10700, 11100), w("4ac.", 11100, 11900)]},
        {"start_ms": 12600, "end_ms": 15800, "text": "Right. And how many roots?",
         "words": [w("Right.", 12600, 13000), w("And", 13200, 13400), w("how", 13400, 13600),
                   w("many", 13600, 13900), w("roots?", 13900, 15800)]},
    ],
}


def test_language_change_ends_a_sentence():
    words = [{**w("already", 0, 500), "language": "en"}, {**w("Верно.", 1000, 1500), "language": "ru"}]
    assert [[x["text"] for x in s] for s in split_sentences(words)] == [["already"], ["Верно."]]


def test_capital_letter_of_a_new_whisper_segment_starts_a_sentence():
    words = [w("спасибо", 0, 500), {**w("Здорово,", 900, 1500), "starts_segment": True},
             {**w("сегодня", 1500, 2000), "starts_segment": True}]
    assert [[x["text"] for x in s] for s in split_sentences(words)] == [["спасибо"], ["Здорово,", "сегодня"]]


def test_segments_split_on_language_change():
    asr = {
        "language": "mixed", "duration_ms": 4000,
        "segments": [
            {"language": "ru", "words": [w("Например:", 0, 900)]},
            {"language": "en", "words": [w("I", 1000, 1100), w("have", 1100, 1400), w("lost", 1400, 1900)]},
        ],
    }
    transcript, _ = build_transcript(asr, TURNS)
    TranscriptPayload(**transcript)
    assert [(s["speaker"], s["language"], s["text"]) for s in transcript["segments"]] == [
        ("SPEAKER_00", "ru", "Например:"), ("SPEAKER_00", "en", "I have lost"),
    ]


def test_words_get_speaker_with_most_overlap():
    words = [w("a", 3900, 4200), w("b", 9800, 10300)]
    result = merge_speakers(words, TURNS)
    assert [x["speaker"] for x in result] == ["SPEAKER_00", "SPEAKER_01"]


def test_word_in_a_gap_gets_nearest_speaker():
    result = merge_speakers([w("hmm", 9000, 9300)], TURNS)
    assert result[0]["speaker"] == "SPEAKER_01"


def test_segments_split_on_speaker_change():
    segs = group_segments(merge_speakers([x for s in ASR["segments"] for x in s["words"]], TURNS))
    assert [s["speaker"] for s in segs] == ["SPEAKER_00", "SPEAKER_01", "SPEAKER_00"]
    assert segs[1]["text"] == "b squared minus 4ac."
    assert segs[1]["start_ms"] == 10000


def test_question_detection_ru_en():
    assert is_question("Что такое дискриминант")
    assert is_question("b squared?")
    assert not is_question("Это квадратное уравнение.")


def test_teacher_talks_more_and_asks_questions():
    segs = [
        {"speaker": "A", "start_ms": 0, "end_ms": 2000, "text": "Да."},
        {"speaker": "B", "start_ms": 2000, "end_ms": 9000, "text": "Сегодня корни. Как найти дискриминант? Почему?"},
    ]
    teacher, scores = find_teacher(segs)
    assert teacher == "B"
    assert scores["B"]["question_share"] == 1.0


def test_pause_before_student_answer():
    segs = [
        {"speaker": "T", "start_ms": 0, "end_ms": 1000},
        {"speaker": "S", "start_ms": 7000, "end_ms": 8000},
        {"speaker": "T", "start_ms": 8500, "end_ms": 9000},
        {"speaker": "S", "start_ms": 10000, "end_ms": 11000},
    ]
    pauses = find_pauses(segs, {"T": "teacher", "S": "student"}, threshold_ms=5000)
    assert pauses == [{"after_segment": 0, "start_ms": 1000, "end_ms": 7000}]


def test_pause_threshold_comes_from_config(monkeypatch):
    assert pause_threshold_ms() == 5000
    monkeypatch.setenv("STUDENT_PAUSE_SECONDS", "3.5")
    assert pause_threshold_ms() == 3500


def test_build_transcript_matches_contract():
    transcript, scores = build_transcript(ASR, TURNS, threshold_ms=5000)
    TranscriptPayload(**transcript)
    roles = {s["label"]: s["role"] for s in transcript["speakers"]}
    assert roles == {"SPEAKER_00": "teacher", "SPEAKER_01": "student"}
    assert transcript["pauses"] == [{"after_segment": 0, "start_ms": 3800, "end_ms": 10000}]
    text = format_transcript(transcript)
    assert "Teacher  00:00" in text and "Student  00:10" in text and "pause 6.2 s" in text


def test_single_speaker_is_the_teacher():
    turns = [{"speaker": "SPEAKER_00", "start_ms": 0, "end_ms": 16000}]
    transcript, _ = build_transcript(ASR, turns)
    assert transcript["speakers"] == [{"label": "SPEAKER_00", "role": "teacher"}]
    assert transcript["pauses"] == []


# ---------- sentence smoothing and voice refinement ----------


def sentence_words(texts, speaker="SPEAKER_00", start=0, step=1000):
    words = []
    for i, text in enumerate(texts):
        words.append({**w(text, start + i * step, start + (i + 1) * step), "speaker": speaker})
    return words


def test_split_sentences_on_terminal_punctuation():
    words = sentence_words(["Привет,", "класс.", "Как", "дела?", "Хорошо"])
    result = [[x["text"] for x in s] for s in split_sentences(words)]
    assert result == [["Привет,", "класс."], ["Как", "дела?"], ["Хорошо"]]


def test_smoothing_gives_a_sentence_one_speaker():
    words = sentence_words(["Да,", "куда", "потом", "вода?"])
    words[0]["speaker"] = "SPEAKER_01"                    # one word jumped to the other speaker
    assert {x["speaker"] for x in smooth_by_sentence(words)} == {"SPEAKER_00"}


def _speaker_words(replies, step=500):
    """[("A", "one two"), ...] -> words without punctuation, `step` ms each."""
    words = []
    for speaker, text in replies:
        for x in text.split():
            words.append({**w(x, len(words) * step, (len(words) + 1) * step), "speaker": speaker})
    return words


def _labels(words):
    return "".join(x["speaker"] for x in words)


def test_long_text_without_punctuation_is_split_by_speaker():
    """Whisper lost the full stops: short answers must not go to the teacher."""
    words = _speaker_words([("T", "what is the past form of go"), ("S", "went"), ("T", "correct and the verb eat"),
                            ("S", "ate"), ("T", "excellent what about the verb buy")])
    assert words[-1]["end_ms"] == 10000
    words.append({**w("now", 10000, 10500), "speaker": "T"})
    assert _labels(smooth_by_sentence(mark_replies(words))) == _labels(words)
    assert len(split_sentences(mark_replies(words))) == 5


def test_short_sentence_is_split_only_between_whole_replies():
    replies = _speaker_words([("T", "how are you today"), ("S", "i am fine")])
    assert _labels(smooth_by_sentence(mark_replies(replies))) == "TTTTSSS"
    jump = _speaker_words([("S", "yes"), ("T", "where does the water go")])
    assert set(_labels(smooth_by_sentence(mark_replies(jump)))) == {"T"}


def _dialogue():
    """Teacher asks, student answers; pyannote glued the middle into one speaker."""
    texts = [
        ["Что", "такое", "атом?"], ["Это", "частица", "вещества."],
        ["А", "что", "внутри?"], ["Ядро", "и", "электроны."],
        ["Хорошо,", "а", "заряд?"], ["Ядро", "заряжено", "положительно."],
    ]
    words, voices = [], {}
    for i, sentence in enumerate(texts):
        for j, text in enumerate(sentence):
            start = i * 4000 + j * 1000
            words.append({**w(text, start, start + 1000), "speaker": "SPEAKER_00"})
        voices[i * 4000] = np.array([1.0, 0.0]) if i % 2 == 0 else np.array([0.0, 1.0])
    for x in words[-3:]:
        x["speaker"] = "SPEAKER_01"                         # pyannote only separated the last sentence

    def embed(start_ms, end_ms):
        return voices[start_ms]

    return words, embed


def test_voice_refinement_separates_glued_speakers():
    words, embed = _dialogue()
    result = refine_by_voice(smooth_by_sentence(words), embed)
    segments = group_segments(result)
    assert len(segments) == 6
    assert len({s["speaker"] for s in segments}) == 2
    assert segments[0]["speaker"] == segments[2]["speaker"] != segments[1]["speaker"]


def test_voice_refinement_keeps_pyannote_when_one_voice():
    words, _ = _dialogue()
    same = lambda a, b: np.array([1.0, 0.0])  # noqa: E731
    words = smooth_by_sentence(words)
    assert refine_by_voice(words, same) == words


def test_voice_refinement_ignores_one_unusual_sentence():
    """One sentence sounds different from all the others: it is not a second person, pyannote stays."""
    words = [{**w(f"Фраза{i}.", i * 2000, i * 2000 + 1000), "speaker": f"SPEAKER_0{i % 2}"} for i in range(12)]
    odd = lambda a, b: np.array([0.0, 1.0]) if a == 6000 else np.array([1.0, 0.0])  # noqa: E731
    assert refine_by_voice(words, odd) == words


def test_voice_refinement_needs_two_pyannote_speakers():
    words, embed = _dialogue()
    words = [{**x, "speaker": "SPEAKER_00"} for x in smooth_by_sentence(words)]
    assert refine_by_voice(words, embed) == words
