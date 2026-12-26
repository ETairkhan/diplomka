import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BookOpen, Upload, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogTrigger } from "@/components/ui/dialog";
import Step from "./Step";

function FirstSteps() {
    const { t } = useTranslation();

    return (
        <ol className="mb-6 grid gap-6 lg:grid-cols-3">
            <Step
                number={1}
                icon={BookOpen}
                title="students.stepSubject"
                text="students.stepSubjectText"
            >
                <Button asChild className="h-10">
                    <Link to="/org/subjects">{t("students.addSubject")}</Link>
                </Button>
            </Step>
            <Step
                number={2}
                icon={UserPlus}
                title="students.stepStudent"
                text="students.stepStudentText"
            >
                <DialogTrigger asChild>
                    <Button variant="outline" className="h-10">
                        {t("students.invite")}
                    </Button>
                </DialogTrigger>
            </Step>
            <Step
                number={3}
                icon={Upload}
                title="students.stepLesson"
                text="students.stepLessonText"
                locked
            >
                <Button
                    variant="secondary"
                    className="h-10 text-muted-foreground disabled:opacity-100"
                    disabled
                >
                    {t("students.afterConsent")}
                </Button>
            </Step>
        </ol>
    );
}

export default FirstSteps;
