import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";

type Props = {
    text?: string;
};

function Notice({ text }: Props) {
    const { t } = useTranslation();

    // An open window hides the page from screen readers, except for elements with aria-live.
    return (
        <div
            role="status"
            aria-live="polite"
            className="pointer-events-none fixed inset-x-4 bottom-20 z-40 flex justify-end md:right-6 md:bottom-6"
        >
            {text && (
                <p className="flex items-center gap-2.5 rounded-lg bg-slate-900 px-4 py-3 text-sm text-white shadow-lg">
                    <Check className="size-4 shrink-0 text-green-400" />
                    {t(text)}
                </p>
            )}
        </div>
    );
}

export default Notice;
