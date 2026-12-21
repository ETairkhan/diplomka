import { useState } from "react";
import type { ComponentProps } from "react";
import { Eye, EyeOff } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";

function PasswordInput(props: ComponentProps<"input">) {
    const { t } = useTranslation();
    const [show, setShow] = useState(false);

    return (
        <div className="relative">
            <Input {...props} type={show ? "text" : "password"} className="h-11 pr-11" />
            <button
                type="button"
                aria-label={t(show ? "common.hidePassword" : "common.showPassword")}
                onClick={() => setShow(!show)}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-muted-foreground hover:text-foreground"
            >
                {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
        </div>
    );
}

export default PasswordInput;
