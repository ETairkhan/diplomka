import { useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Clock } from "lucide-react";
import { getConsents, giveConsent, isOutdated, withdrawConsent } from "@/api/consents";
import type { Consent, ConsentText } from "@/api/consents";
import type { Student } from "@/api/students";
import FormError from "@/components/FormError";
import LoadState from "@/components/LoadState";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { formatDateTime } from "@/lib/dates";
import { fillNames } from "@/lib/names";
import FullText from "./FullText";
import Withdraw from "./Withdraw";

type Props = {
    student: Student;
    text: ConsentText;
};

function isActive(consent?: Consent): boolean {
    return !!consent && !consent.revoked_at;
}

function ConsentDetails({ student, text }: Props) {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const notice = useRef<HTMLParagraphElement>(null);
    const { screen, withdraw } = text.content;
    const switchId = "training-" + student.id;
    const consents = useQuery({
        queryKey: ["students", student.id, "consents"],
        queryFn: () => getConsents(student.id),
    });
    const change = useMutation({
        mutationFn: (allowed: boolean) =>
            allowed
                ? giveConsent(student.id, "training", text)
                : withdrawConsent(student.id, "training"),
        onError: (error) => {
            if (isOutdated(error)) {
                queryClient.invalidateQueries({ queryKey: ["consent-text"] });
            }
        },
        onSettled: () => queryClient.invalidateQueries({ queryKey: ["students"] }),
        // Quick clicks are sent one after another, so the last one wins.
        scope: { id: switchId },
    });

    if (!consents.data) {
        return <LoadState failed={consents.isError} onRetry={() => consents.refetch()} />;
    }

    // The server sends the newest records first.
    const processing = consents.data.find((c) => c.type === "processing");
    const training = consents.data.find((c) => c.type === "training");
    const given = isActive(processing);
    const trainingGiven = isActive(training);

    let error = "";
    if (change.isError) {
        error = isOutdated(change.error) ? "consent.changed" : "errors.server";
    }

    let note = screen.processing.hint;
    if (processing) {
        note = t(given ? "consent.givenAt" : "consent.revokedAt", {
            date: formatDateTime(processing.revoked_at ?? processing.given_at),
            version: processing.text_version,
        });
    }

    return (
        <>
            {processing && !given && (
                <p
                    ref={notice}
                    tabIndex={-1}
                    className="flex gap-2.5 rounded-lg bg-status-yellow-bg p-3 text-[13px] leading-[1.5] text-status-yellow-text"
                >
                    <Clock className="mt-0.5 size-4 shrink-0" />
                    {fillNames(withdraw.text, { student: student.full_name })}
                </p>
            )}
            <div className="rounded-lg bg-background px-4 pt-4 pb-2">
                <p className="text-sm font-medium">{t("consent.processing")}</p>
                <p className="mt-1 text-xs text-muted-foreground">{note}</p>
                <div className="mt-1 flex flex-wrap justify-between gap-x-4">
                    <FullText text={text} student={student.full_name} />
                    {given ? (
                        <Withdraw
                            student={student}
                            text={text}
                            training={trainingGiven}
                            onClose={() => notice.current?.focus()}
                        />
                    ) : (
                        <Button asChild variant="link" className="h-10 px-0 text-[13px]">
                            <Link to={"/consent/" + student.id}>{screen.accept}</Link>
                        </Button>
                    )}
                </div>
            </div>
            <div className="flex gap-3">
                <Switch
                    id={switchId}
                    checked={change.isPending ? change.variables : trainingGiven}
                    disabled={!given && !trainingGiven}
                    onCheckedChange={(allowed) => change.mutate(allowed)}
                    aria-describedby={switchId + "-note"}
                />
                <div>
                    <Label htmlFor={switchId} className="leading-[1.4] font-normal">
                        {screen.training.label}
                    </Label>
                    <p id={switchId + "-note"} className="mt-1 text-xs text-muted-foreground">
                        {screen.training.hint}
                    </p>
                </div>
            </div>
            <FormError error={given || trainingGiven ? error : ""} />
        </>
    );
}

export default ConsentDetails;
