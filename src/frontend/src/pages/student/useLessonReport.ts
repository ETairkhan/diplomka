import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { getStudents } from "@/api/students";
import useLessons from "@/pages/lessons/useLessons";
import loadReport from "./loadReport";
import whyNoReport from "./whyNoReport";

function useLessonReport() {
    const { lessonId = "" } = useParams();
    const students = useQuery({ queryKey: ["students"], queryFn: getStudents });
    const lessons = useLessons();
    const lesson = lessons.data?.find(({ id }) => id === lessonId);
    const report = useQuery({
        queryKey: ["report", lessonId],
        queryFn: () => loadReport(lesson!),
        enabled: !!lesson && !whyNoReport(lesson),
    });
    const failed = [students, lessons, report].filter(({ isError }) => isError);

    return {
        lesson,
        isForeign: !!lessons.data && !lesson,
        subjects: students.data?.flatMap((student) => student.subjects),
        report: report.data,
        failed: failed.length > 0,
        retry: () => failed.forEach((query) => query.refetch()),
    };
}

export default useLessonReport;
