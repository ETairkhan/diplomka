import type { Lesson, LessonAnalysis } from "@/api/lessons";
import { getStatus } from "@/lib/status";

export type LessonResult = Lesson & LessonAnalysis;

type LessonTopics = Pick<Lesson, "subject_id" | "lesson_date"> & {
    topics: { topic_id: string; title: string; index: number | null; advice?: string }[];
};

export type MapTopic = {
    id: string;
    title: string;
    subjectId: string;
    index: number;
    previous?: number;
    date: string;
    advice?: string;
};

// The lessons come from the server starting with the latest one.
export function buildMap(lessons: LessonTopics[]): MapTopic[] {
    const map = new Map<string, MapTopic>();
    for (const { subject_id, lesson_date, topics } of lessons) {
        for (const { topic_id, title, index, advice } of topics) {
            const later = map.get(topic_id);
            if (index === null) {
                continue;
            }
            if (later) {
                later.previous ??= index;
            } else {
                map.set(topic_id, {
                    id: topic_id,
                    title,
                    subjectId: subject_id,
                    index,
                    date: lesson_date,
                    advice,
                });
            }
        }
    }
    return [...map.values()].sort((a, b) => a.index - b.index);
}

export function countTopics(topics: MapTopic[]) {
    return (["green", "yellow", "red"] as const).map((status) => ({
        status,
        count: topics.filter(({ index }) => getStatus(index) === status).length,
    }));
}

export function averageIndex(topics: MapTopic[]): number {
    return Math.floor(topics.reduce((sum, { index }) => sum + index, 0) / topics.length);
}
