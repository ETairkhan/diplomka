import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslation } from "react-i18next";
import type { AssessedTopic } from "@/api/lessons";
import FormError from "@/components/FormError";
import StatusBadge from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { DialogClose, DialogFooter } from "@/components/ui/dialog";
import { grades, gradeSchema } from "./schemas";
import type { GradeValues } from "./schemas";
import statusColors from "./statusColors";

const cards = {
    not_learned:
        "has-checked:border-status-red has-checked:bg-status-red-bg has-checked:ring-status-red",
    partly_learned:
        "has-checked:border-status-yellow has-checked:bg-status-yellow-bg has-checked:ring-status-yellow",
    learned:
        "has-checked:border-status-green has-checked:bg-status-green-bg has-checked:ring-status-green",
};

type Props = {
    topic: AssessedTopic;
    saving: boolean;
    error: string;
    onSave: (values: GradeValues) => void;
};

function GradeForm({ topic, saving, error, onSave }: Props) {
    const { t } = useTranslation();
    const { status, model_status } = topic;
    const {
        register,
        handleSubmit,
        formState: { errors },
    } = useForm<GradeValues>({
        resolver: zodResolver(gradeSchema),
        defaultValues: { status: status === "not_assessed" ? undefined : status },
    });

    return (
        <form onSubmit={handleSubmit(onSave)} noValidate className="flex flex-col gap-5">
            <p className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary px-4 py-3 text-[13px]">
                {t("report.systemGrade")}
                <StatusBadge status={statusColors[model_status]} />
            </p>
            <fieldset>
                <legend className="mb-1.5 text-[13px] leading-4 font-medium">
                    {t("report.yourGrade")}
                </legend>
                <div className="space-y-2">
                    {grades.map((grade) => (
                        <label
                            key={grade}
                            className={
                                "flex cursor-pointer items-center gap-3 rounded-xl border border-input px-4 py-3 has-checked:ring-1 has-focus-visible:ring-3 has-focus-visible:ring-ring/50 " +
                                cards[grade]
                            }
                        >
                            <input
                                type="radio"
                                value={grade}
                                autoFocus={grade === status}
                                aria-describedby="status-note"
                                className="size-4 shrink-0 accent-primary outline-none"
                                {...register("status")}
                            />
                            <span>
                                <span className="block text-sm font-medium">
                                    {t("report.grade_" + grade)}
                                </span>{" "}
                                <span className="block text-xs text-slate-600">
                                    {t("report.gradeText_" + grade)}
                                </span>
                            </span>
                        </label>
                    ))}
                </div>
                <p
                    id="status-note"
                    className={
                        "mt-2 " +
                        (errors.status
                            ? "text-sm text-status-red-text"
                            : "text-xs text-muted-foreground")
                    }
                >
                    {t(errors.status?.message ?? "report.gradeHint")}
                </p>
            </fieldset>
            <FormError error={error} />
            <DialogFooter>
                <DialogClose asChild>
                    <Button
                        type="button"
                        variant="outline"
                        className="h-11 px-4 text-[15px]"
                        disabled={saving}
                    >
                        {t("common.cancel")}
                    </Button>
                </DialogClose>
                <Button type="submit" className="h-11 px-4 text-[15px]" disabled={saving}>
                    {t("common.save")}
                </Button>
            </DialogFooter>
        </form>
    );
}

export default GradeForm;
