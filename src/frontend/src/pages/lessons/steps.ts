import type { Lesson } from "@/api/lessons";

export const STEP_COUNT = 7;

const DAY = 24 * 60 * 60 * 1000;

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

export function isReportWritten({ processing_stage, processing_state }: Lesson): boolean {
    return processing_stage === "report_generation" && processing_state === "completed";
}

// A lesson is completed after the analysis, and the reports for a student and a parent come later.
export function isReportPending(lesson: Lesson): boolean {
    if (lesson.status !== "completed") {
        return false;
    }
    if (lesson.processing_stage === "analysis") {
        // The server orders no reports for some lessons, for example for the oldest ones.
        return Date.now() - Date.parse(lesson.created_at) < DAY;
    }
    const { processing_state: state } = lesson;
    return state === "queued" || state === "processing" || state === "retrying";
}

export function stepOf({ processing_stage, processing_state }: Lesson): number {
    const isWaiting = processing_stage === "audio_preparation" && processing_state === "queued";
    return processing_stage && !isWaiting ? steps[processing_stage] : 1;
}
