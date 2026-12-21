import { useTranslation } from "react-i18next";

type Props = {
    title: string;
};

function Stub({ title }: Props) {
    const { t } = useTranslation();

    return (
        <div>
            <h1 className="text-2xl font-semibold">{t(title)}</h1>
            <div className="mt-6 rounded-lg border border-dashed bg-card p-10 text-center text-muted-foreground">
                {t("common.soon")}
            </div>
        </div>
    );
}

export default Stub;
