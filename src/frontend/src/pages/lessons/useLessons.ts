import { useQuery } from "@tanstack/react-query";
import { getLessons } from "@/api/lessons";
import type { Lesson } from "@/api/lessons";
import { isInProgress, isReportPending } from "./steps";

function isChanging(lesson: Lesson) {
    return isInProgress(lesson) || isReportPending(lesson);
}

function useLessons() {
    return useQuery({
        queryKey: ["lessons"],
        queryFn: getLessons,
        refetchInterval: ({ state }) => state.data?.some(isChanging) && 5000,
    });
}

export default useLessons;
