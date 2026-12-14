from ml.contracts import TranscriptPayload
from ml.diarization import (
    build_transcript,
    find_pauses,
    find_teacher,
    format_transcript,
    group_segments,
    is_question,
    merge_speakers,
    pause_threshold_ms,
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
