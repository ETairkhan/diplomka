import { useQuery } from "@tanstack/react-query";
import { getConsentText } from "@/api/consents";
import { getStudents } from "@/api/students";
import { useUser } from "@/auth/auth-context";

function useConsentData() {
    const { role } = useUser();
    const students = useQuery({ queryKey: ["students"], queryFn: getStudents });
    const text = useQuery({
        queryKey: ["consent-text", role],
        queryFn: () => getConsentText(role),
        // The consent is saved with the version on the screen, so the text must not change by itself.
        staleTime: Infinity,
    });

    return {
        students: students.data,
        text: text.data,
        failed: students.isError || text.isError,
        retry: () => {
            students.refetch();
            text.refetch();
        },
    };
}

export default useConsentData;
