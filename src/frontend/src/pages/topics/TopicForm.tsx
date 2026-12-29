import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslation } from "react-i18next";
import type { Topic } from "@/api/topics";
import Field from "@/components/Field";
import FormError from "@/components/FormError";
import { Button } from "@/components/ui/button";
import { DialogClose, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { topicSchema } from "./schemas";
import type { TopicValues } from "./schemas";

type Props = {
    topic?: Topic;
    defaultName?: string;
    saving: boolean;
    error: string;
    onSave: (values: TopicValues) => void;
};

function TopicForm({ topic, defaultName = "", saving, error, onSave }: Props) {
    const { t } = useTranslation();
    const {
        register,
        handleSubmit,
        formState: { errors },
    } = useForm<TopicValues>({
        resolver: zodResolver(topicSchema),
        defaultValues: { name: topic?.name ?? defaultName, description: topic?.description ?? "" },
    });

    return (
        <form onSubmit={handleSubmit(onSave)} noValidate className="flex flex-col gap-5">
            <Field id="name" label="topics.topicName" error={errors.name?.message}>
                <Input
                    id="name"
                    autoComplete="off"
                    aria-invalid={!!errors.name}
                    aria-describedby="name-note"
                    {...register("name")}
                />
            </Field>
            <Field
                id="description"
                label="topics.description"
                hint="topics.descriptionHint"
                error={errors.description?.message}
            >
                <Textarea
                    id="description"
                    aria-invalid={!!errors.description}
                    aria-describedby="description-note"
                    {...register("description")}
                />
            </Field>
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
                    {t(topic ? "common.save" : "common.add")}
                </Button>
            </DialogFooter>
        </form>
    );
}

export default TopicForm;
