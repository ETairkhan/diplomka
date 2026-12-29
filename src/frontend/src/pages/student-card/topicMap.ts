import type { Lesson, LessonAnalysis } from "@/api/lessons";

export type LessonResult = Lesson & LessonAnalysis;

export type MapTopic = {
    id: string;
    title: string;
    subjectId: string;
    index: number;
    previous?: number;
    date: string;
};

// The lessons come from the server starting with the latest one.
export function buildMap(lessons: LessonResult[]): MapTopic[] {
    const map = new Map<string, MapTopic>();
    for (const { subject_id, lesson_date, topics } of lessons) {
        for (const { topic_id, title, index } of topics) {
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
                });
            }
        }
    }
    return [...map.values()].sort((a, b) => a.index - b.index);
}

export function averageIndex(topics: MapTopic[]): number {
    return Math.floor(topics.reduce((sum, { index }) => sum + index, 0) / topics.length);
}
