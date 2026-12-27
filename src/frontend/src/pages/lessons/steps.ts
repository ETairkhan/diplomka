import type { Lesson } from "@/api/lessons";

export const STEP_COUNT = 7;

// The requirements show the first two server stages as one step, "Audio cleaning".
const steps = {
    audio_preparation: 2,
    denoise_vad: 2,
    transcription: 3,
    diarization: 4,
    analysis: 5,
    report_generation: 6,
};

// "uploaded" is not here: the file may never arrive if the teacher cancels the upload.
export function isInProgress({ status }: Lesson): boolean {
    return status === "queued" || status === "processing";
}

export function stepOf({ processing_stage, processing_state }: Lesson): number {
    const isWaiting = processing_stage === "audio_preparation" && processing_state === "queued";
    return processing_stage && !isWaiting ? steps[processing_stage] : 1;
}
