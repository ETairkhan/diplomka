import { useTranslation } from "react-i18next";
import { RefreshCw } from "lucide-react";
import type { Material } from "@/api/materials";
import type { Topic } from "@/api/topics";
import Badge from "@/components/Badge";

type Props = {
    status: Material["status"];
    topics: Topic[];
};

function FileStatus({ status, topics }: Props) {
    const { t } = useTranslation();
    const waiting = topics.filter((topic) => topic.status === "suggested").length;
    const confirmed = topics.filter((topic) => topic.status === "confirmed").length;

    if (status === "failed") {
        return <Badge color="red">{t("subjects.failed")}</Badge>;
    }
    if (status !== "ready") {
        return (
            <span className="inline-flex items-center gap-2 text-[13px] font-medium text-primary">
                <RefreshCw className="size-4 shrink-0 motion-safe:animate-spin" />
                {t("subjects.processing")}
            </span>
        );
    }
    if (waiting > 0) {
        return <Badge color="yellow">{t("subjects.waiting", { count: waiting })}</Badge>;
    }
    if (confirmed > 0) {
        return <Badge color="green">{t("subjects.confirmed", { count: confirmed })}</Badge>;
    }
    return <Badge color="gray">{t("subjects.noTopics")}</Badge>;
}

export default FileStatus;
