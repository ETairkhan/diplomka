import { useTranslation } from "react-i18next";
import { Clock } from "lucide-react";
import { STEP_COUNT } from "@/pages/lessons/steps";

type Props = {
    isUploading: boolean;
};

function NextSteps({ isUploading }: Props) {
    const { t } = useTranslation();

    return (
        <section aria-labelledby="next-steps" className="rounded-xl border bg-card">
            <h2 id="next-steps" className="border-b px-6 py-4 font-semibold">
                {t("upload.next")}
            </h2>
            <ol className="px-6 pt-3.5">
                {Array.from({ length: STEP_COUNT }, (_, index) => index + 1).map((step) => (
                    <li
                        key={step}
                        aria-current={isUploading && step === 1 ? "step" : undefined}
                        className="group relative flex gap-3 pb-6 not-last:before:absolute not-last:before:top-6 not-last:before:bottom-0 not-last:before:left-[11px] not-last:before:w-0.5 not-last:before:bg-border"
                    >
                        <span
                            aria-hidden
                            className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-medium text-primary group-aria-[current=step]:bg-primary group-aria-[current=step]:text-primary-foreground"
                        >
                            {step}
                        </span>
                        <div className="-mt-0.5">
                            <p className="text-sm font-medium">{t("lessons.step_" + step)}</p>
                            <p className="text-xs leading-5 text-muted-foreground">
                                {t("upload.step_" + step)}
                            </p>
                        </div>
                    </li>
                ))}
            </ol>
            <p className="mx-6 mb-6 flex gap-2.5 rounded-lg bg-background p-4 text-[13px] leading-5 text-slate-600">
                <Clock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                {t("upload.storage")}
            </p>
        </section>
    );
}

export default NextSteps;
