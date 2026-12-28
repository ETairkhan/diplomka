import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

type Props = {
    to: string;
    parent: string;
    current: string;
};

function Breadcrumbs({ to, parent, current }: Props) {
    const { t } = useTranslation();

    return (
        <nav
            aria-label={t("common.path")}
            className="-mt-3 flex min-h-10 flex-wrap items-center gap-2 text-[13px] text-muted-foreground"
        >
            <Link to={to} className="font-medium hover:text-foreground">
                {parent}
            </Link>
            <span aria-hidden>/</span>
            <span className="wrap-anywhere">{current}</span>
        </nav>
    );
}

export default Breadcrumbs;
