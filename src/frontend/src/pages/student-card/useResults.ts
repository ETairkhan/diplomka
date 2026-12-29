import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { getLessonAnalysis } from "@/api/lessons";
import type { Lesson } from "@/api/lessons";
import type { LessonResult } from "./topicMap";

async function loadResult(lesson: Lesson): Promise<LessonResult> {
    return { ...lesson, ...(await getLessonAnalysis(lesson.id)) };
}

function useResults(lessons?: Lesson[]) {
    const completed = lessons?.filter(({ status }) => status === "completed") ?? [];

    return useQuery({
        queryKey: ["results", completed.map(({ id }) => id)],
        queryFn: () => Promise.all(completed.map(loadResult)),
        enabled: !!lessons,
        // The map stays on the page while the result of one more lesson is loading.
        placeholderData: keepPreviousData,
        // One request per lesson is too much for every return to the tab.
        refetchOnWindowFocus: false,
    });
}

export default useResults;
