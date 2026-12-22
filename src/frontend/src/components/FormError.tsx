import { useTranslation } from "react-i18next";

type Props = {
    error: string;
};

function FormError({ error }: Props) {
    const { t } = useTranslation();

    if (!error) {
        return null;
    }

    return (
        <p role="alert" className="rounded-lg bg-status-red-bg p-3 text-sm text-status-red-text">
            {t(error)}
        </p>
    );
}

export default FormError;
