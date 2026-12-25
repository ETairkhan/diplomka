import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy } from "lucide-react";
import FormError from "@/components/FormError";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatDay } from "@/lib/dates";
import type { CreatedInvite } from "./useCreateInvite";

type Props = {
    invite: CreatedInvite;
};

function InviteReady({ invite }: Props) {
    const { t } = useTranslation();
    const [copied, setCopied] = useState(false);
    const [error, setError] = useState("");
    const url = new URL(invite.invite_url, window.location.origin).href;

    async function copy() {
        try {
            await navigator.clipboard.writeText(url);
            setError("");
            setCopied(true);
        } catch {
            setError("team.copyFailed");
        }
    }

    return (
        <>
            <DialogHeader>
                <DialogTitle>{t("team.ready")}</DialogTitle>
                <DialogDescription>
                    {t("team.readyText", {
                        email: invite.email,
                        date: formatDay(invite.expires_at),
                    })}
                </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-3 sm:flex-row">
                <Input
                    aria-label={t("team.link")}
                    value={url}
                    readOnly
                    onFocus={(e) => e.target.select()}
                />
                <Button className="h-11 px-4" onClick={copy}>
                    {copied ? <Check /> : <Copy />}
                    {t(copied ? "common.copied" : "common.copy")}
                </Button>
            </div>
            <FormError error={error} />
            <p className="text-xs text-muted-foreground">{t("team.linkNote")}</p>
        </>
    );
}

export default InviteReady;
