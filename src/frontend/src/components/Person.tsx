import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import Avatar from "./Avatar";

type Props = {
    name: string;
    note: ReactNode;
    isMe?: boolean;
    to?: string;
    children?: ReactNode;
};

function Person({ name, note, isMe, to, children }: Props) {
    const { t } = useTranslation();

    return (
        <div className="flex items-center gap-2.5">
            <Avatar name={name} small />
            <div className="min-w-0 wrap-anywhere">
                <p className="font-medium text-foreground">
                    {to ? (
                        <Link to={to} className="hover:text-primary hover:underline">
                            {name}
                        </Link>
                    ) : isMe ? (
                        t("common.you", { name })
                    ) : (
                        name
                    )}
                </p>
                <p className="text-xs text-muted-foreground">{note}</p>
                {children}
            </div>
        </div>
    );
}

export default Person;
