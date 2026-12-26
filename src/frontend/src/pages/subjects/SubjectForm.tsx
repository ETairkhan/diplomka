import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ApiError } from "@/api/client";
import { createSubject } from "@/api/subjects";
import type { Subject } from "@/api/subjects";
import Field from "@/components/Field";
import FormError from "@/components/FormError";
import { Button } from "@/components/ui/button";
import {
    DialogClose,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { newSubjectSchema } from "./schemas";
import type { NewSubject } from "./schemas";

type Props = {
    onCreated: (subject: Subject) => void;
};

function SubjectForm({ onCreated }: Props) {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const creation = useMutation({
        // By default a request made offline waits silently and is sent later, even from a closed window.
        networkMode: "always",
        mutationFn: createSubject,
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ["subjects"] }),
    });
    const {
        register,
        handleSubmit,
        setError,
        formState: { errors },
    } = useForm<NewSubject>({
        resolver: zodResolver(newSubjectSchema),
        defaultValues: { name: "" },
    });
    const isTaken = (error: Error | null) => error instanceof ApiError && error.status === 409;

    function onSubmit({ name }: NewSubject) {
        creation.mutate(name, {
            onSuccess: onCreated,
            onError: (error) => {
                if (isTaken(error)) {
                    setError("name", { message: "subjects.taken" }, { shouldFocus: true });
                }
            },
        });
    }

    return (
        <>
            <DialogHeader>
                <DialogTitle>{t("subjects.new")}</DialogTitle>
                <DialogDescription>{t("subjects.newText")}</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
                <Field id="name" label="subjects.name" error={errors.name?.message}>
                    <Input
                        id="name"
                        autoComplete="off"
                        aria-invalid={!!errors.name}
                        aria-describedby="name-note"
                        {...register("name")}
                    />
                </Field>
                <FormError
                    error={creation.isError && !isTaken(creation.error) ? "errors.server" : ""}
                />
                <DialogFooter>
                    <DialogClose asChild>
                        <Button type="button" variant="outline" className="h-11 px-4 text-[15px]">
                            {t("common.cancel")}
                        </Button>
                    </DialogClose>
                    <Button
                        type="submit"
                        className="h-11 px-4 text-[15px]"
                        disabled={creation.isPending}
                    >
                        {t("subjects.create")}
                    </Button>
                </DialogFooter>
            </form>
        </>
    );
}

export default SubjectForm;
