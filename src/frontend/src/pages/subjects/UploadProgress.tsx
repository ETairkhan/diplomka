import { useTranslation } from "react-i18next";

type Props = {
    value?: number;
};

function UploadProgress({ value }: Props) {
    const { t } = useTranslation();

    return (
        <div className="mt-1 flex max-w-64 items-center gap-2">
            <progress
                value={value}
                max={100}
                aria-label={t("subjects.uploading")}
                className="h-1 w-full appearance-none overflow-hidden rounded-full bg-secondary indeterminate:bg-primary/40 motion-safe:indeterminate:animate-pulse [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:bg-primary"
            />
            {value !== undefined && (
                <span className="text-xs whitespace-nowrap text-muted-foreground">
                    {t("common.percent", { value })}
                </span>
            )}
        </div>
    );
}

export default UploadProgress;
