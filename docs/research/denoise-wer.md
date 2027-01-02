# Noise reduction: DeepFilterNet, Demucs and RNNoise by WER

Task SR-56. Requirements FR-5.2, FR-5.3, FR-5.4, NFR-5.2. Measured on 1 and 2 January 2027.

**Demucs (`htdemucs`) is connected to stage 1: it is the best of the three models. But NFR-5.2 is not met: on these recordings
no model makes WER lower than recognition without cleaning.**

## Results

WER of large-v3, all recordings of one sound counted together:

| Sound | Words | No cleaning | DeepFilterNet | Demucs | RNNoise |
| :-- | --: | --: | --: | --: | --: |
| clean | 1201 | 4.9 % | 6.4 % | 5.6 % | 9.5 % |
| kitchen 10 dB | 1201 | 6.4 % | 7.5 % | 5.9 % | 12.0 % |
| kitchen 0 dB | 1201 | 6.7 % | 12.8 % | 7.8 % | 11.9 % |
| cafeteria 10 dB | 1201 | 7.1 % | 12.8 % | 7.4 % | 18.3 % |
| cafeteria 0 dB | 1201 | 18.9 % | 47.0 % | 23.2 % | 62.6 % |
| all | 6005 | 8.8 % | 17.3 % | 10.0 % | 22.9 % |

| Model | Change of WER, points (95 % CI) | Clean sound only | Cleaning time / audio |
| :-- | --: | --: | --: |
| DeepFilterNet | +8.5 (+7.0 to +10.3) | +1.5 (0.0 to +3.2) | 0.034 |
| Demucs | +1.2 (+0.5 to +2.0) | +0.7 (-0.6 to +2.0) | 0.174 |
| RNNoise | +14.1 (+12.0 to +16.3) | +4.6 (+2.5 to +7.1) | 0.088 |

- Demucs is close to no cleaning everywhere except the loudest cafeteria noise. The other two remove quiet speech together
  with the noise, and the loud cafeteria more than doubles their errors.
- Whisper was trained on noisy sound, so it reads the original better than a cleaned copy with lost parts of speech.
- An earlier run of Demucs, with its random time shift on and without splitting into parts of 60 s, gave 464 errors in 4,750 words
  on the three lessons. The connected version gives 507, no cleaning gives 439. Both runs are worse than no cleaning.

## Conclusion

1. Demucs stays in the pipeline, because FR-5.2 needs a model and this one does the least harm.
2. It is better to switch noise reduction off by default and leave it as a choice for one recording (FR-5.4). Now the API and
   the upload form switch it on by default.
3. Cleaning makes a lesson longer to process: 10 s for 60 s of sound on an Apple M5 GPU and 17 s on its CPU. The target server
   is not measured (NFR-1.1).

## Speaker separation

DER of the transcript with the original and the cleaned sound, the words are the same in both columns. The times of the
reference are approximate, as in [eval-wer-der.md](eval-wer-der.md).

| Recording | Sound | Original | Demucs |
| :-- | :-- | --: | --: |
| en-1 | clean | 17.3 % | 17.3 % |
| en-1 | kitchen 10 dB | 14.7 % | 14.6 % |
| ru-1 | clean | 17.3 % | 16.5 % |
| ru-1 | kitchen 10 dB | 16.6 % | 17.6 % |
| mixed-1 | clean | 13.4 % | 13.4 % |
| mixed-1 | kitchen 10 dB | 59.7 % | 59.7 % |

Cleaning does not change the speakers, so stage 3 uses the same file as recognition. On the noisy mixed lesson the separation
fails with and without cleaning: noise is a risk for stage 3 that this task does not solve.

## Long silence

[research/silence.py](../../research/silence.py) joins 12 s of a lesson, a gap, the same 12 s and a gap. The gap is 15 or 60 s of
digital silence or of quiet room noise. Silence and noise without speech were checked too. Modes `ru` and `mixed`, large-v3.

- Whisper wrote no invented words, also in 60 s without any speech. Silero VAD skips these parts.
- In the `mixed` mode one real word ("Давай") got a time code in the middle of a 15-second gap, because speech before and after
  it was decoded as one piece. Pieces with more than 5 s between them are not joined now (`MAX_PAUSE_MS` in `ml/language.py`),
  and the time code is right.
- The WER of the mixed lesson is the same with this limit: 11 errors on the clean sound and 18 with kitchen noise, of 301
  words. A limit of 2 s gave 14 and 24 errors, so it was not used.

## How it was measured

- Script: [research/denoise_wer.py](../../research/denoise_wer.py), commands in [research/README.md](../../research/README.md).
- Speech: the three role-played lessons of SR-36 (en, ru, mixed, 8.5 minutes, 950 words) and 15 sentences of FLEURS in Russian
  (251 words).
- Noise: real recordings of a kitchen and a university cafeteria from [DEMAND](https://zenodo.org/records/1227121), mixed in at
  10 and 0 dB. Then ffmpeg levels the volume, as in the service.
- Demucs runs with the code of the service (`ml/denoise.py`), the other two with their own packages and default settings.
- The change of WER is paired: the same sentences with and without cleaning. Bootstrap, 1,000 samples. The same sentences are
  used with every noise, so the real intervals are wider.
- Apple M5, float16 on the GPU, Python 3.11. demucs 4.1.0, deepfilternet 0.5.6, pyrnnoise 0.4.6, torch 2.8.0,
  faster-whisper 1.2.1.

## What is left

1. The noise is mixed in by a script. Repeat on lessons with a real bad microphone, echo and background voices.
2. Measure the time on the target server.
