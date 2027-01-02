import { useTranslation } from "react-i18next";
import SectionLink from "@/components/SectionLink";
import Player from "@/pages/report/Player";
import ReportView from "./ReportView";
import useLessonReport from "./useLessonReport";

function MyReport() {
    const { t } = useTranslation();
    const found = useLessonReport();

    return (
        <div className="@container">
            <ReportView
                found={found}
                words="myLessons"
                list={{ path: "/student/lessons", title: t("menu.myLessons") }}
                player={<Player duration={found.report?.duration_ms} />}
            >
                <section className="rounded-xl border border-blue-200 bg-accent px-6 pt-5 pb-4">
                    <h2 className="text-[15px] font-semibold">{t("lessonReport.map")}</h2>
                    <p className="mt-1.5 mb-3 text-[13px] text-slate-600">
                        {t("lessonReport.mapText")}
                    </p>
                    <SectionLink to={"/student/map?subject=" + found.lesson?.subject_id}>
                        {t("lessonReport.openMap")}
                    </SectionLink>
                </section>
            </ReportView>
        </div>
    );
}

export default MyReport;
