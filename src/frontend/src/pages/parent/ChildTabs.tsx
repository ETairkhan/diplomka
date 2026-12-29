import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { Student } from "@/api/students";
import { firstName } from "@/lib/names";

type Props = {
    items: Student[];
    selected: string;
};

function ChildTabs({ items, selected }: Props) {
    const { t } = useTranslation();

    return (
        <nav aria-label={t("parent.child")} className="mb-5 md:hidden">
            <ul className="flex flex-wrap gap-2">
                {items.map(({ id, full_name }) => (
                    <li key={id}>
                        <Link
                            to={{ search: "?child=" + id }}
                            aria-current={id === selected || undefined}
                            className="flex h-10 items-center rounded-full border border-input bg-card px-4 text-sm font-medium aria-current:border-primary aria-current:bg-primary aria-current:text-primary-foreground"
                        >
                            {firstName(full_name)}
                        </Link>
                    </li>
                ))}
            </ul>
        </nav>
    );
}

export default ChildTabs;
