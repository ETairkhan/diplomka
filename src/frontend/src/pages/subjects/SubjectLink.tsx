import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BookOpen } from "lucide-react";
import type { Subject } from "@/api/subjects";
import useMaterials from "./useMaterials";

type Props = {
    subject: Subject;
    path: string;
    isOpen: boolean;
};

function SubjectLink({ subject, path, isOpen }: Props) {
    const { t } = useTranslation();
    const { data } = useMaterials(subject.id);
    const confirmed = data?.topics.filter((topic) => topic.status === "confirmed");

    return (
        <Link
            to={path}
            aria-current={isOpen ? "page" : undefined}
            className={
                "flex min-h-14 items-center gap-3 rounded-lg px-4 py-2 text-sm font-medium " +
                (isOpen ? "bg-accent text-primary" : "hover:bg-secondary")
            }
        >
            <BookOpen className={"size-5 shrink-0 " + (isOpen ? "" : "text-muted-foreground")} />
            <span className="min-w-0 wrap-anywhere">
                {subject.name}
                {data && confirmed && (
                    <span className="block text-xs font-normal text-slate-600">
                        {t("subjects.files", { count: data.files.length })}
                        {" · "}
                        {t("subjects.topics", { count: confirmed.length })}
                    </span>
                )}
            </span>
        </Link>
    );
}

export default SubjectLink;
