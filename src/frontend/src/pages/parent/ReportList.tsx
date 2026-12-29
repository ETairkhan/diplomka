import type { Lesson, LessonReport } from "@/api/lessons";
import type { Student } from "@/api/students";
import ReportRow from "./ReportRow";

type Props = {
    label?: string;
    lessons: Lesson[];
    reports: (Lesson & LessonReport)[];
    subjects: Student["subjects"];
};

function ReportList({ label, lessons, reports, subjects }: Props) {
    return (
        <ul aria-label={label} className="divide-y divide-muted px-4 md:px-6">
            {lessons.map((lesson) => (
                <ReportRow
                    key={lesson.id}
                    lesson={lesson}
                    title={reports.find(({ id }) => id === lesson.id)?.title}
                    subject={
                        subjects.length > 1
                            ? subjects.find(({ id }) => id === lesson.subject_id)?.name
                            : undefined
                    }
                />
            ))}
        </ul>
    );
}

export default ReportList;
