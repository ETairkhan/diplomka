import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import FormError from "./FormError";

type Props = {
    label: string;
    path: string;
};

function CopyLink({ label, path }: Props) {
    const { t } = useTranslation();
    const [copied, setCopied] = useState(false);
    const [error, setError] = useState("");
    const url = new URL(path, window.location.origin).href;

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
            <div className="flex flex-col gap-3 sm:flex-row">
                <Input aria-label={label} value={url} readOnly onFocus={(e) => e.target.select()} />
                <Button className="h-11 px-4" onClick={copy}>
                    {copied ? <Check /> : <Copy />}
                    {t(copied ? "common.copied" : "common.copy")}
                </Button>
            </div>
            <FormError error={error} />
        </>
    );
}

export default CopyLink;
