import { useEffect, useRef } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Check, Shield } from "lucide-react";
import { giveConsent, isOutdated } from "@/api/consents";
import type { ConsentText } from "@/api/consents";
import type { Student } from "@/api/students";
import FormError from "@/components/FormError";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { fillNames } from "@/lib/names";
import FullText from "./FullText";
import { consentSchema } from "./schemas";
import type { ConsentChoice } from "./schemas";

const types = ["processing", "training"] as const;

type Props = {
    student: Student;
    text: ConsentText;
    back: string;
};

function ConsentForm({ student, text, back }: Props) {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const heading = useRef<HTMLHeadingElement>(null);
    const { screen } = text.content;
    const {
        register,
        handleSubmit,
        reset,
        formState: { errors },
    } = useForm<ConsentChoice>({
        resolver: zodResolver(consentSchema),
        defaultValues: { processing: false, training: false },
    });
    const giving = useMutation({
        mutationFn: async (choice: ConsentChoice) => {
            // Processing goes last, so an error always means that it is not given yet.
            if (choice.training) {
                await giveConsent(student.id, "training", text);
            }
            await giveConsent(student.id, "processing", text);
        },
        onSuccess: () =>
            queryClient.invalidateQueries({ queryKey: ["students"], refetchType: "all" }),
        onError: (error) => {
            if (isOutdated(error)) {
                reset();
                queryClient.invalidateQueries({ queryKey: ["consent-text"] });
            }
        },
    });

    // The form of the next child opens in the same place, so the page goes back to its beginning.
    useEffect(() => heading.current?.focus(), []);

    let error = "";
    if (giving.isError) {
        error = isOutdated(giving.error) ? "consent.changed" : "errors.server";
    }

    return (
        <>
            <div className="flex size-12 items-center justify-center rounded-full bg-accent text-primary">
                <Shield className="size-6" />
            </div>
            <h1
                ref={heading}
                tabIndex={-1}
                className="mt-3.5 text-[22px] leading-tight font-bold outline-none"
            >
                {screen.title}
            </h1>
            <p className="mt-2 text-sm leading-[1.5] text-muted-foreground">
                {fillNames(screen.subtitle, { student: student.full_name })}
            </p>

            <ul className="mt-6 flex flex-col gap-3 rounded-lg bg-background py-4 pr-2 pl-4 text-sm text-slate-700">
                {screen.points.map((point) => (
                    <li key={point} className="flex gap-2.5">
                        <Check className="mt-0.5 size-4 shrink-0 text-status-green" />
                        {point}
                    </li>
                ))}
            </ul>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4">
                <FullText text={text} student={student.full_name} />
                <p className="text-xs text-muted-foreground">
                    {t("consent.version", { version: text.version })}
                </p>
            </div>

            <form
                onSubmit={handleSubmit((choice) => giving.mutate(choice))}
                noValidate
                className="mt-2 flex flex-col gap-6 border-t pt-6"
            >
                {types.map((type) => {
                    const problem = errors[type]?.message;
                    return (
                        <div key={type} className="flex gap-3">
                            <input
                                id={type}
                                type="checkbox"
                                className="size-4.5 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-ring"
                                aria-invalid={!!problem}
                                aria-describedby={type + "-note"}
                                {...register(type)}
                            />
                            <div>
                                <Label htmlFor={type} className="leading-[1.4]">
                                    {screen[type].label}
                                </Label>
                                <p
                                    id={type + "-note"}
                                    className={
                                        "mt-1 " +
                                        (problem
                                            ? "text-sm text-status-red-text"
                                            : "text-xs text-muted-foreground")
                                    }
                                >
                                    {problem ? t(problem) : screen[type].hint}
                                </p>
                            </div>
                        </div>
                    );
                })}
                <FormError error={error} />
                <div className="flex flex-col-reverse gap-3 sm:flex-row">
                    <Button
                        asChild
                        variant="outline"
                        className="h-12 text-[15px] sm:h-11 sm:flex-1"
                    >
                        <Link to={back}>{screen.later}</Link>
                    </Button>
                    <Button
                        type="submit"
                        className="h-12 text-[15px] sm:h-11 sm:flex-1"
                        disabled={giving.isPending}
                    >
                        {screen.accept}
                    </Button>
                </div>
            </form>
        </>
    );
}

export default ConsentForm;
