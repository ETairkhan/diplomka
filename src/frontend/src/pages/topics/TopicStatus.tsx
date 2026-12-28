import { useTranslation } from "react-i18next";
import type { Topic } from "@/api/topics";
import Badge from "@/components/Badge";

type Props = {
    status: Topic["status"];
};

function TopicStatus({ status }: Props) {
    const { t } = useTranslation();

    if (status === "confirmed") {
        return <Badge color="green">{t("topics.confirmed")}</Badge>;
    }
    return <Badge color="yellow">{t("topics.new")}</Badge>;
}

export default TopicStatus;
