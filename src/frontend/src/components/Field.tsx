import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Label } from "@/components/ui/label";

type Props = {
    id: string;
    label: string;
    hint?: string;
    error?: string;
    children: ReactNode;
};

function Field({ id, label, hint, error, children }: Props) {
    const { t } = useTranslation();
    const note = error || hint;

    return (
        <div className="flex flex-col gap-1.5">
            <Label htmlFor={id} className="text-[13px] leading-4">
                {t(label)}
            </Label>
            {children}
            {note && (
                <p
                    id={id + "-note"}
                    className={
                        error ? "text-sm text-status-red-text" : "text-xs text-muted-foreground"
                    }
                >
                    {t(note)}
                </p>
            )}
        </div>
    );
}

export default Field;
