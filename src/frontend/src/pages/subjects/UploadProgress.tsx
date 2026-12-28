import { useTranslation } from "react-i18next";
import ProgressBar from "@/components/ProgressBar";

type Props = {
    value?: number;
};

function UploadProgress({ value }: Props) {
    const { t } = useTranslation();

    return (
        <div className="mt-1 flex max-w-64 items-center gap-2">
            <ProgressBar value={value} />
            {value !== undefined && (
                <span className="text-xs whitespace-nowrap text-muted-foreground">
                    {t("common.percent", { value })}
                </span>
            )}
        </div>
    );
}

export default UploadProgress;
