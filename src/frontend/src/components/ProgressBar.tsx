import { useTranslation } from "react-i18next";
import { cn } from "cn";

type Props = {
    value?: number;
    className?: string;
};

function ProgressBar({ value, className }: Props) {
    const { t } = useTranslation();

    return (
        <progress
            value={value}
            max={100}
            aria-label={t("common.uploading")}
            className={cn(
                "h-1 w-full appearance-none overflow-hidden rounded-full bg-secondary indeterminate:bg-primary/40 motion-safe:indeterminate:animate-pulse [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:bg-primary",
                className
            )}
        />
    );
}

export default ProgressBar;
