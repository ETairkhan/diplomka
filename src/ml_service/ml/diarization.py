"""Stage 3. Speaker separation (FR-6.2 - FR-6.4, FR-6.6).

1. pyannote.audio finds who speaks when (speaker turns).
2. Every word from Whisper gets the speaker whose turn covers it best; a sentence gets one speaker.
3. The speaker of each sentence is checked by its voice (embedding of the sentence, two clusters),
   because pyannote can glue quick exchanges into one turn.
4. Words of one speaker in one language that follow each other become one segment: "speaker - time - text".
5. The teacher is the speaker with the larger score from speech time and questions.
6. A student pause is a silence of STUDENT_PAUSE_SECONDS or more between a teacher
   segment and the student's answer.

pyannote/speaker-diarization-3.1 is a gated model: accept its terms on huggingface.co
and put a read token into HF_TOKEN (.env).
"""
from __future__ import annotations

import os
import re
from functools import lru_cache
from itertools import groupby

PIPELINE = "pyannote/speaker-diarization-3.1"
SAMPLE_RATE = 16000
MAX_SENTENCE_MS = 10000        # nobody says one sentence this long: Whisper lost the punctuation
MIN_REPLY_WORDS = 3            # this many words in a row are a reply, not a mistake at the edge of a turn
SEGMENT_GAP_MS = 2000          # a silence this long starts a new segment even for the same speaker


def pause_threshold_ms() -> int:
    """STUDENT_PAUSE_SECONDS from the environment, 5 s by default (FR-6.6)."""
    return int(float(os.getenv("STUDENT_PAUSE_SECONDS", "5")) * 1000)


# ---------- 1. Speaker turns ----------


def allow_pyannote_checkpoints() -> None:
    """torch 2.6+ loads checkpoints with weights_only=True.

    These are the classes the pyannote 3.x checkpoints contain; allowing them is safer than
    switching weights_only off.
    """
    import torch
    from pyannote.audio.core.model import Introspection
    from pyannote.audio.core.task import Problem, Resolution, Specifications

    torch.serialization.add_safe_globals(
        [torch.torch_version.TorchVersion, Introspection, Specifications, Problem, Resolution]
    )


@lru_cache(maxsize=1)
def load_pipeline():
    token = os.getenv("HF_TOKEN", "")
    if not token or token.startswith("replace-with"):
        raise RuntimeError(f"HF_TOKEN is not set: {PIPELINE} is a gated model, see ml/diarization.py")
    import torch
    from pyannote.audio import Pipeline

    allow_pyannote_checkpoints()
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


def split_sentences(words: list[dict]) -> list[list[dict]]:
    """Cut a word list into sentences. A sentence ends at . ? ! or an ellipsis.

    Whisper can leave out the full stop between two replies, so there are three more borders: another
    language, a new Whisper segment that begins with a capital letter (`starts_segment`), and a change
    of speaker found by `mark_replies` (`starts_reply`).
    """
    sentences: list[list[dict]] = []
    current: list[dict] = []
    for w in words:
        new_reply = w.get("starts_segment") and w["text"][:1].isupper()
        new_reply = new_reply or w.get("starts_reply")
        if current and (new_reply or w.get("language") != current[-1].get("language")):
            sentences.append(current)
            current = []
        current.append(w)
        if w["text"].rstrip("\"')»").endswith((".", "?", "!", "…")):
            sentences.append(current)
            current = []
    if current:
        sentences.append(current)
    return sentences


def _main_speaker(words: list[dict]) -> str:
    weight: dict[str, int] = {}
    for w in words:
        weight[w["speaker"]] = weight.get(w["speaker"], 0) + max(w["end_ms"] - w["start_ms"], 1)
    return max(weight, key=lambda k: weight[k])


def _speaker_runs(words: list[dict]) -> list[list[dict]]:
    """Neighbouring words with the same speaker."""
    return [list(run) for _, run in groupby(words, key=lambda w: w["speaker"])]


def mark_replies(words: list[dict]) -> list[dict]:
    """Mark the words where another speaker begins inside one "sentence" (`starts_reply`).

    Whisper sometimes writes a minute of a dialogue without a single full stop. Such text is one
    sentence for `split_sentences`, and smoothing would give all of it to one speaker. In a sentence
    longer than MAX_SENTENCE_MS every change of speaker is a border. In a shorter one both sides must
    have MIN_REPLY_WORDS words, so that a single word that jumped to the other speaker is still smoothed.
    """
    result: list[dict] = []
    for sentence in split_sentences(words):
        runs = _speaker_runs(sentence)
        too_long = sentence[-1]["end_ms"] - sentence[0]["start_ms"] > MAX_SENTENCE_MS
        for i, run in enumerate(runs):
            border = i > 0 and (too_long or min(len(runs[i - 1]), len(run)) >= MIN_REPLY_WORDS)
            result.extend({**w, "starts_reply": True} if border and j == 0 else w for j, w in enumerate(run))
    return result


def smooth_by_sentence(words: list[dict]) -> list[dict]:
    """Give all words of one sentence the speaker who talks longest inside it.

    pyannote turns are imprecise at the edges of short replies, so single words ("Да,", "А,")
    can jump to the other speaker in the middle of a sentence.
    """
    result: list[dict] = []
    for sentence in split_sentences(words):
        speaker = _main_speaker(sentence)
        result.extend({**w, "speaker": speaker} for w in sentence)
    return result


# ---------- 2b. Refine by voice ----------

EMBEDDING_MODEL = "pyannote/wespeaker-voxceleb-resnet34-LM"
MIN_SENTENCE_MS = 600          # shorter pieces carry too little voice to compare
SAME_VOICE = 0.8               # two voice clusters closer than this are one person
MIN_VOICE_SHARE = 0.1          # a cluster with fewer sentences is an unusual sentence, not a second person


@lru_cache(maxsize=1)
def load_embedding_model():
    import torch
    from pyannote.audio.pipelines.speaker_verification import PretrainedSpeakerEmbedding

    allow_pyannote_checkpoints()
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    return PretrainedSpeakerEmbedding(EMBEDDING_MODEL, device=device, use_auth_token=os.getenv("HF_TOKEN", ""))


def voice_embedder(samples):
    """Return a function (start_ms, end_ms) -> voice vector for a prepared WAV (float32 samples)."""
    import numpy as np
    import torch

    model = load_embedding_model()

    def embed(start_ms: int, end_ms: int):
        clip = torch.from_numpy(samples[start_ms * 16:end_ms * 16])[None, None]
        vec = np.asarray(model(clip))[0]
        return vec / np.linalg.norm(vec)

    return embed


def refine_by_voice(words: list[dict], embed) -> list[dict]:
    """Re-label sentences by clustering their voice, for a one-to-one lesson (two speakers).

    pyannote can glue quick exchanges into one long turn when the pauses between the speakers are
    short. A voice vector of each sentence does not have this problem. The two voice clusters get
    the pyannote labels they overlap most, so the labels stay the same. A sentence that is too
    short to embed keeps its pyannote label. Nothing changes when there is no second voice
    or when the second cluster is only a sentence or two that sound unusual.

    `words` already carry `speaker` from pyannote. `embed(start_ms, end_ms)` returns a unit vector.
    """
    import numpy as np
    from sklearn.cluster import AgglomerativeClustering

    labels = sorted({w["speaker"] for w in words})
    sentences = split_sentences(words)
    usable = [s for s in sentences if s[-1]["end_ms"] - s[0]["start_ms"] >= MIN_SENTENCE_MS]
    if len(labels) < 2 or len(usable) < 4:
        return words

    vectors = np.stack([embed(s[0]["start_ms"], s[-1]["end_ms"]) for s in usable])
    cluster = AgglomerativeClustering(n_clusters=2, metric="cosine", linkage="average").fit_predict(vectors)
    centres = [vectors[cluster == k].mean(axis=0) for k in (0, 1)]
    if min(np.sum(cluster == 0), np.sum(cluster == 1)) < MIN_VOICE_SHARE * len(usable):
        return words
    similarity = float(centres[0] @ centres[1] / (np.linalg.norm(centres[0]) * np.linalg.norm(centres[1])))
    if similarity >= SAME_VOICE:
        return words

    # which pyannote label does each cluster mostly hold? (time of the sentence's words)
    overlap = {(k, lab): 0 for k in (0, 1) for lab in labels}
    for sentence, k in zip(usable, cluster, strict=True):
        for w in sentence:
            overlap[(int(k), w["speaker"])] += max(w["end_ms"] - w["start_ms"], 1)
    best = max(
        ((a, b) for a in labels for b in labels if a != b),
        key=lambda pair: overlap[(0, pair[0])] + overlap[(1, pair[1])],
    )
    mapping = {0: best[0], 1: best[1]}

    new_label = {id(s): mapping[int(k)] for s, k in zip(usable, cluster, strict=True)}
    result: list[dict] = []
    for sentence in sentences:
        speaker = new_label.get(id(sentence))
        result.extend({**w, "speaker": speaker or w["speaker"]} for w in sentence)
    return result


# ---------- 3. Segments ----------


def group_segments(words: list[dict]) -> list[dict]:
    """Join words into segments. A new speaker, another language or a long silence starts a new one."""
    segments: list[dict] = []
    for w in words:
        last = segments[-1] if segments else None
        same = last and last["speaker"] == w["speaker"] and last["language"] == w.get("language")
        if same and w["start_ms"] - last["end_ms"] < SEGMENT_GAP_MS:
            last["words"].append(w)
            last["end_ms"] = max(last["end_ms"], w["end_ms"])
        else:
            segments.append({
                "speaker": w["speaker"], "start_ms": w["start_ms"], "end_ms": w["end_ms"],
                "language": w.get("language"), "words": [w],
            })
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


def build_transcript(
    asr_result: dict, turns: list[dict], threshold_ms: int | None = None, embed=None
) -> tuple[dict, dict]:
    """ASR result + speaker turns -> (`TranscriptPayload` from ml/contracts.py, teacher scores).

    With `embed` (see `voice_embedder`) the sentence labels are refined by voice.
    """
    words = [
        {**w, "language": seg.get("language"), "starts_segment": i == 0}
        for seg in asr_result["segments"] for i, w in enumerate(seg["words"])
    ]
    words = smooth_by_sentence(mark_replies(merge_speakers(words, turns)))
    if embed is not None:
        words = refine_by_voice(words, embed)
    segments = group_segments(words)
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


def with_roles(transcript: dict, roles: dict[str, str]) -> dict:
    """The transcript with the roles corrected by the teacher (FR-6.4). The pauses depend on the roles.

    When the labels are not the same, the speech was separated again and the roles may belong to other people.
    """
    if roles.keys() != {s["label"] for s in transcript["speakers"]}:
        return transcript
    return {
        **transcript,
        "speakers": [{**s, "role": roles[s["label"]]} for s in transcript["speakers"]],
        "pauses": find_pauses(transcript["segments"], roles),
    }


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
