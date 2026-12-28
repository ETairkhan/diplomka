import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { CirclePlay, Upload } from "lucide-react";
import { getStudents } from "@/api/students";
import EmptyState from "@/components/EmptyState";
import LoadState from "@/components/LoadState";
import PageHeader from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import LessonList from "./LessonList";
import { isInProgress } from "./steps";
import useLessons from "./useLessons";

function Lessons() {
    const { t } = useTranslation();
    const lessons = useLessons();
    const students = useQuery({ queryKey: ["students"], queryFn: getStudents });

    if (!lessons.data || !students.data) {
        return (
            <LoadState
                failed={lessons.isError || students.isError}
                onRetry={() => {
                    lessons.refetch();
                    students.refetch();
                }}
            />
        );
    }

    const tabs = {
        all: lessons.data,
        processing: lessons.data.filter(isInProgress),
        completed: lessons.data.filter(({ status }) => status === "completed"),
        failed: lessons.data.filter(({ status }) => status === "failed"),
    };

    return (
        <>
            <PageHeader title={t("menu.lessons")} subtitle={t("lessons.subtitle")}>
                <Button asChild className="size-10 md:hidden">
                    <Link to="/teacher/upload" aria-label={t("menu.upload")}>
                        <Upload className="size-5" />
                    </Link>
                </Button>
            </PageHeader>
            {tabs.all.length === 0 ? (
                <EmptyState icon={CirclePlay} title="lessons.empty" text="lessons.emptyText" />
            ) : (
                <Tabs defaultValue="all" className="@container">
                    <TabsList className="@max-2xl:flex-wrap @max-2xl:gap-2 @max-2xl:border-b-0">
                        {Object.entries(tabs).map(([tab, items]) => (
                            <TabsTrigger
                                key={tab}
                                value={tab}
                                className="@max-2xl:h-10 @max-2xl:gap-1 @max-2xl:rounded-full @max-2xl:border @max-2xl:border-input @max-2xl:bg-card @max-2xl:px-3.5 @max-2xl:text-[13px] @max-2xl:font-medium @max-2xl:aria-selected:border-foreground @max-2xl:aria-selected:bg-foreground @max-2xl:aria-selected:text-white"
                            >
                                {t("lessons.tab_" + tab)}{" "}
                                <span aria-hidden className="@2xl:hidden">
                                    ·
                                </span>
                                <span className="text-xs font-medium @max-2xl:text-[13px] @2xl:rounded-full @2xl:bg-secondary @2xl:px-2 @2xl:py-0.5">
                                    {items.length}
                                </span>
                            </TabsTrigger>
                        ))}
                    </TabsList>
                    {Object.entries(tabs).map(([tab, items]) => (
                        <TabsContent key={tab} value={tab}>
                            <LessonList lessons={items} students={students.data} />
                        </TabsContent>
                    ))}
                    <p className="mt-4 text-xs text-muted-foreground">{t("lessons.legend")}</p>
                </Tabs>
            )}
        </>
    );
}

export default Lessons;
