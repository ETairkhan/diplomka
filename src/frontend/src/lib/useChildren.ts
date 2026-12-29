import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { getStudents } from "@/api/students";

function useChildren() {
    const [params] = useSearchParams();
    const { data, isError, refetch } = useQuery({ queryKey: ["students"], queryFn: getStudents });

    return {
        children: data,
        child: data?.find(({ id }) => id === params.get("child")) ?? data?.[0],
        failed: isError,
        retry: refetch,
    };
}

export default useChildren;
