import { useQuery } from "@tanstack/react-query";
import { getLessons } from "@/api/lessons";
import { isInProgress } from "./steps";

function useLessons() {
    return useQuery({
        queryKey: ["lessons"],
        queryFn: getLessons,
        refetchInterval: ({ state }) => state.data?.some(isInProgress) && 5000,
    });
}

export default useLessons;
