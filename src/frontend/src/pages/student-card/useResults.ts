import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { Lesson } from "@/api/lessons";

function useResults<T>(name: string, load: (lessonId: string) => Promise<T>, lessons?: Lesson[]) {
    const completed = lessons?.filter(({ status }) => status === "completed") ?? [];

    return useQuery({
        queryKey: [name, completed.map(({ id }) => id)],
        queryFn: () =>
            Promise.all(
                completed.map(async (lesson) => ({ ...lesson, ...(await load(lesson.id)) }))
            ),
        enabled: !!lessons,
        // The map stays on the page while the result of one more lesson is loading.
        placeholderData: keepPreviousData,
        // One request per lesson is too much for every return to the tab.
        refetchOnWindowFocus: false,
    });
}

export default useResults;
