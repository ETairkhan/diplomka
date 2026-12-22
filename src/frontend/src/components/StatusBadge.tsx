import { useTranslation } from "react-i18next";
import type { Status } from "@/lib/status";

const colors: Record<Status, string> = {
    red: "bg-status-red-bg text-status-red-text",
    yellow: "bg-status-yellow-bg text-status-yellow-text",
    green: "bg-status-green-bg text-status-green-text",
};

const dots: Record<Status, string> = {
    red: "bg-status-red",
    yellow: "bg-status-yellow",
    green: "bg-status-green",
};

type Props = {
    status: Status;
};

function StatusBadge({ status }: Props) {
    const { t } = useTranslation();

    return (
        <span
            className={
                "inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium " +
                colors[status]
            }
        >
            <span className={"size-1.5 rounded-full " + dots[status]} />
            {t("status." + status)}
        </span>
    );
}

export default StatusBadge;
