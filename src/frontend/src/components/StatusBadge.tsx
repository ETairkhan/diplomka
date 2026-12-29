import { useTranslation } from "react-i18next";
import type { Status } from "@/lib/status";
import Badge from "./Badge";

type Props = {
    status: Status | "gray";
};

function StatusBadge({ status }: Props) {
    const { t } = useTranslation();

    return <Badge color={status}>{t("status." + status)}</Badge>;
}

export default StatusBadge;
