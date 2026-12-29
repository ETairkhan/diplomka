import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";

const languages = ["mixed", "en", "ru"];

function LanguageCards(props: ComponentProps<"input">) {
    const { t } = useTranslation();

    return (
        <fieldset>
            <legend className="mb-1.5 text-[13px] leading-4 font-medium">
                {t("lessons.language")}
            </legend>
            <div className="grid gap-3 @lg:grid-cols-3">
                {languages.map((language) => (
                    <label
                        key={language}
                        className="flex min-h-18 cursor-pointer items-center gap-2.5 rounded-xl border border-input px-3 py-2 has-disabled:cursor-not-allowed has-disabled:opacity-50 has-checked:border-primary has-checked:bg-accent has-checked:ring-1 has-checked:ring-primary has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
                    >
                        <input
                            type="radio"
                            value={language}
                            className="size-4 shrink-0 accent-primary outline-none"
                            {...props}
                        />
                        <span>
                            <span className="block text-sm font-medium">
                                {t("lessons.language_" + language)}
                            </span>{" "}
                            <span className="block text-xs text-slate-600">
                                {t("upload.language_" + language)}
                            </span>
                        </span>
                    </label>
                ))}
            </div>
        </fieldset>
    );
}

export default LanguageCards;
