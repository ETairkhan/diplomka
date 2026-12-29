import { useQuery } from "@tanstack/react-query";
import { getLessonReport } from "@/api/lessons";
import { getStudents } from "@/api/students";
import useLessons from "@/pages/lessons/useLessons";
import { buildMap } from "@/pages/student-card/topicMap";
import useResults from "@/pages/student-card/useResults";

// A parent looks at one child at a time, a student sees everything that the server gives.
function useProgress(childId?: string) {
    const students = useQuery({ queryKey: ["students"], queryFn: getStudents });
    const allLessons = useLessons();
    const lessons = allLessons.data?.filter(({ student_id }) => !childId || student_id === childId);
    const reports = useResults("reports", getLessonReport, lessons);
    const failed = [students, allLessons, reports].filter(({ isError }) => isError);

    // The server lists a subject twice when it is taught in two languages.
    const subjects = students.data
        ?.filter(({ id }) => !childId || id === childId)
        .flatMap((student) => student.subjects)
        .filter(({ id }, i, all) => all.findIndex((subject) => subject.id === id) === i);
    // Lessons of a subject the student no longer takes stay in the feed only.
    const current = reports.data?.filter(({ subject_id }) =>
        subjects?.some(({ id }) => id === subject_id)
    );

    return {
        subjects,
        lessons,
        reports: reports.data,
        topics: buildMap(current ?? []),
        failed: failed.length > 0,
        retry: () => failed.forEach((query) => query.refetch()),
    };
}

export default useProgress;
