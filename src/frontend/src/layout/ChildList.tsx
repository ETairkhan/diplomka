import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import Avatar from "@/components/Avatar";
import { firstName } from "@/lib/names";
import useChildren from "@/lib/useChildren";

function ChildList() {
    const { t } = useTranslation();
    const { children, child } = useChildren();

    if (!children || children.length < 2) {
        return null;
    }

    return (
        <nav aria-label={t("parent.child")} className="mb-2">
            <p className="mb-2 px-3 text-xs font-medium text-muted-foreground uppercase">
                {t("parent.child")}
            </p>
            <ul className="space-y-1">
                {children.map(({ id, full_name, subjects }) => (
                    <li key={id}>
                        <Link
                            to={{ search: "?child=" + id }}
                            aria-current={id === child?.id || undefined}
                            className="flex min-h-11 items-center gap-2 rounded-lg border border-transparent px-2 py-1 hover:bg-secondary aria-current:border-blue-200 aria-current:bg-accent"
                        >
                            <Avatar name={full_name} small />
                            <span className="min-w-0">
                                <span className="block truncate text-[13px] leading-4 font-medium">
                                    {firstName(full_name)}
                                </span>
                                <span className="block truncate text-xs text-slate-600">
                                    {[...new Set(subjects.map(({ name }) => name))].join(", ")}
                                </span>
                            </span>
                        </Link>
                    </li>
                ))}
            </ul>
        </nav>
    );
}

export default ChildList;
