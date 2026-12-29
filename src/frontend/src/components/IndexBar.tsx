import { useTranslation } from "react-i18next";
import { getStatus, statusFills, statusTexts } from "@/lib/status";

type Props = {
    value: number;
};

function IndexBar({ value }: Props) {
    const { t } = useTranslation();
    // Rounded down, so that 79.9 does not become a green 80.
    const percent = Math.floor(value);
    const status = getStatus(percent);

    return (
        <div className="flex items-center gap-2">
            <span className={"w-11 shrink-0 font-medium whitespace-nowrap " + statusTexts[status]}>
                {t("common.percent", { value: percent })}
            </span>
            <span className="h-1.5 w-full max-w-[110px] overflow-hidden rounded-full bg-secondary">
                <span
                    className={"block h-full rounded-full " + statusFills[status]}
                    style={{ width: percent + "%" }}
                />
            </span>
        </div>
    );
}

export default IndexBar;
