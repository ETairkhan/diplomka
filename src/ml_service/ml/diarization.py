"""Stage 3. Speaker separation (FR-6.2 - FR-6.4, FR-6.6).

1. pyannote.audio finds who speaks when (speaker turns).
2. Every word from Whisper gets the speaker whose turn covers it best.
3. Words of one speaker that follow each other become one segment: "speaker - time - text".
4. The teacher is the speaker with the larger share of speech and of questions.
5. A student pause is a silence of STUDENT_PAUSE_SECONDS or more between a teacher
   segment and the student's answer.

pyannote/speaker-diarization-3.1 is a gated model: accept its terms on huggingface.co
and put a read token into HF_TOKEN (.env).
"""
from __future__ import annotations

import os
import re
from functools import lru_cache

PIPELINE = "pyannote/speaker-diarization-3.1"
SAMPLE_RATE = 16000
SEGMENT_GAP_MS = 2000          # a silence this long starts a new segment even for the same speaker


def pause_threshold_ms() -> int:
    """STUDENT_PAUSE_SECONDS from the environment, 5 s by default (FR-6.6)."""
    return int(float(os.getenv("STUDENT_PAUSE_SECONDS", "5")) * 1000)


# ---------- 1. Speaker turns ----------


@lru_cache(maxsize=1)
def load_pipeline():
    token = os.getenv("HF_TOKEN", "")
    if not token or token.startswith("replace-with"):
        raise RuntimeError(f"HF_TOKEN is not set: {PIPELINE} is a gated model, see ml/diarization.py")
    import torch
    from pyannote.audio import Pipeline

    pipeline = Pipeline.from_pretrained(PIPELINE, use_auth_token=token)
    if pipeline is None:
        raise RuntimeError(f"can not load {PIPELINE}: accept the model terms on huggingface.co")
    if torch.cuda.is_available():
        pipeline.to(torch.device("cuda"))
    return pipeline


def speaker_turns(wav_path, min_speakers: int = 1, max_speakers: int = 2, pipeline=None) -> list[dict]:
    """Run pyannote on a prepared WAV. Returns [{speaker, start_ms, end_ms}] sorted by time.

    A one-to-one lesson has at most two speakers, so max_speakers is 2 by default.
    """
    import torch

    from ml.asr import read_wav

    waveform = torch.from_numpy(read_wav(wav_path)).unsqueeze(0)     # no torchaudio decoding needed
    annotation = (pipeline or load_pipeline())(
        {"waveform": waveform, "sample_rate": SAMPLE_RATE},
        min_speakers=min_speakers, max_speakers=max_speakers,
    )
    turns = [
        {"speaker": label, "start_ms": int(turn.start * 1000), "end_ms": int(turn.end * 1000)}
        for turn, _, label in annotation.itertracks(yield_label=True)
    ]
    return sorted(turns, key=lambda t: t["start_ms"])


# ---------- 2. Words -> speakers ----------


def _overlap(a_start, a_end, b_start, b_end) -> int:
    return max(0, min(a_end, b_end) - max(a_start, b_start))


def merge_speakers(words: list[dict], turns: list[dict]) -> list[dict]:
    """Give every word the speaker whose turn overlaps it most.

    A word that falls into a gap between turns gets the nearest turn's speaker.
    Words and turns use start_ms / end_ms.
    """
    result = []
    for word in words:
        start, end = word["start_ms"], max(word["end_ms"], word["start_ms"] + 1)
        best, best_overlap = None, 0
        for turn in turns:
            if turn["start_ms"] > end:
                break
            ov = _overlap(start, end, turn["start_ms"], turn["end_ms"])
            if ov > best_overlap:
                best, best_overlap = turn["speaker"], ov
        if best is None and turns:
            middle = (start + end) / 2
            nearest = min(turns, key=lambda t: min(abs(t["start_ms"] - middle), abs(t["end_ms"] - middle)))
            best = nearest["speaker"]
        result.append({**word, "speaker": best or "SPEAKER_00"})
    return result


# ---------- 3. Segments ----------


def group_segments(words: list[dict]) -> list[dict]:
    """Join words of the same speaker into segments; a new speaker or a long silence starts a new one."""
    segments: list[dict] = []
    for w in words:
        last = segments[-1] if segments else None
        if last and last["speaker"] == w["speaker"] and w["start_ms"] - last["end_ms"] < SEGMENT_GAP_MS:
            last["words"].append(w)
            last["end_ms"] = max(last["end_ms"], w["end_ms"])
        else:
            segments.append({"speaker": w["speaker"], "start_ms": w["start_ms"], "end_ms": w["end_ms"], "words": [w]})
    for s in segments:
        s["text"] = " ".join(w["text"] for w in s["words"])
        s["words"] = [{k: w[k] for k in ("text", "start_ms", "end_ms", "probability")} for w in s["words"]]
    return segments


# ---------- 4. Who is the teacher ----------

_QUESTION_START = re.compile(
    r"^(что|как|почему|зачем|какой|какая|какое|какие|сколько|где|когда|кто|чему|чем|можешь|можете|"
    r"what|how|why|which|when|where|who|can|could|do|does|did|is|are|would)\b",
    re.IGNORECASE,
)


def is_question(text: str) -> bool:
    text = text.strip()
    return "?" in text or bool(_QUESTION_START.match(text))


def find_teacher(segments: list[dict]) -> tuple[str | None, dict]:
    """Score = half the speaker's share of speech time + half their share of questions.

    In a one-to-one lesson the teacher usually talks more and asks most of the questions.
    Returns the teacher label and the scores, so the decision can be checked.
    """
    speech: dict[str, int] = {}
    questions: dict[str, int] = {}
    for s in segments:
        speech[s["speaker"]] = speech.get(s["speaker"], 0) + s["end_ms"] - s["start_ms"]
        sentences = re.split(r"(?<=[.!?])\s+", s["text"])
        questions[s["speaker"]] = questions.get(s["speaker"], 0) + sum(is_question(x) for x in sentences)
    if not speech:
        return None, {}
    total_speech = sum(speech.values()) or 1
    total_questions = sum(questions.values())
    scores = {}
    for spk in speech:
        q_share = questions[spk] / total_questions if total_questions else 0.0
        scores[spk] = {
            "speech_share": round(speech[spk] / total_speech, 3),
            "question_share": round(q_share, 3),
            "score": round(0.5 * speech[spk] / total_speech + 0.5 * q_share, 3),
        }
    teacher = max(scores, key=lambda k: scores[k]["score"])
    return teacher, scores


# ---------- 5. Student pauses ----------


def find_pauses(segments: list[dict], roles: dict[str, str], threshold_ms: int | None = None) -> list[dict]:
    """Silences of threshold_ms or more between a teacher segment and the next student segment (FR-6.6)."""
    threshold_ms = pause_threshold_ms() if threshold_ms is None else threshold_ms
    pauses = []
    for i in range(len(segments) - 1):
        cur, nxt = segments[i], segments[i + 1]
        if roles.get(cur["speaker"]) == "teacher" and roles.get(nxt["speaker"]) == "student":
            if nxt["start_ms"] - cur["end_ms"] >= threshold_ms:
                pauses.append({"after_segment": i, "start_ms": cur["end_ms"], "end_ms": nxt["start_ms"]})
    return pauses


# ---------- Whole stage ----------


def build_transcript(asr_result: dict, turns: list[dict], threshold_ms: int | None = None) -> tuple[dict, dict]:
    """ASR result + speaker turns -> (`TranscriptPayload` from ml/contracts.py, teacher scores)."""
    words = [w for seg in asr_result["segments"] for w in seg["words"]]
    segments = group_segments(merge_speakers(words, turns))
    teacher, scores = find_teacher(segments)
    labels = sorted({s["speaker"] for s in segments})
    roles = {label: ("teacher" if label == teacher else "student") for label in labels}
    return {
        "kind": "transcript",
        "language": asr_result["language"] if asr_result["language"] in ("en", "ru", "mixed") else "mixed",
        "duration_ms": asr_result["duration_ms"],
        "speakers": [{"label": label, "role": roles[label]} for label in labels],
        "segments": segments,
        "pauses": find_pauses(segments, roles, threshold_ms),
    }, scores


def format_transcript(transcript: dict) -> str:
    """Readable form: "Teacher  01:02  text"."""
    roles = {s["label"]: s["role"] for s in transcript["speakers"]}
    pauses = {p["after_segment"]: p for p in transcript["pauses"]}
    lines = []
    for i, s in enumerate(transcript["segments"]):
        sec = s["start_ms"] // 1000
        lines.append(f"{roles[s['speaker']].capitalize():8} {sec // 60:02d}:{sec % 60:02d}  {s['text']}")
        if i in pauses:
            p = pauses[i]
            lines.append(f"{'':8} ... pause {(p['end_ms'] - p['start_ms']) / 1000:.1f} s before the answer")
    return "\n".join(lines)
