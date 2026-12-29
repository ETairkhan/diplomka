import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { User } from "@/api/client";
import { useMe, useUser } from "@/auth/auth-context";
import FormError from "@/components/FormError";
import Notice from "@/components/Notice";
import RadioTabs from "@/components/RadioTabs";
import Section from "@/components/Section";
import useNotice from "@/lib/useNotice";
import { reportLanguages } from "./schemas";

function ReportLanguage() {
    const user = useUser();
    const { updateProfile } = useMe();
    const { t } = useTranslation();
    const { notice, showNotice, hideNotice } = useNotice();
    const saving = useMutation({
        // By default a request made offline waits silently and is sent later, even from a closed page.
        networkMode: "always",
        mutationFn: (report_language: User["report_language"]) =>
            updateProfile({ report_language }),
        onMutate: hideNotice,
        onSuccess: () => showNotice("settings.saved"),
        // Quick clicks are sent one after another, so the last one wins.
        scope: { id: "report-language" },
    });

    return (
        <Section title={t("invite.lang")}>
            <div className="flex flex-col gap-4 p-6">
                <RadioTabs
                    label="invite.lang"
                    hideLabel
                    hint="settings.languageHint"
                    options={reportLanguages}
                    className="h-12 sm:h-11"
                    name="report_language"
                    selected={saving.isPending ? saving.variables : user.report_language}
                    onChange={(e) => saving.mutate(e.target.value as User["report_language"])}
                />
                <FormError error={saving.isError ? "errors.server" : ""} />
            </div>
            <Notice text={notice} />
        </Section>
    );
}

export default ReportLanguage;
