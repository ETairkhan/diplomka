import { useRef } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Check, CircleAlert, ListChecks, Plus } from "lucide-react";
import { getSubjects } from "@/api/subjects";
import { confirmTopics, createTopic } from "@/api/topics";
import type { Topic } from "@/api/topics";
import { useUser } from "@/auth/auth-context";
import EmptyState from "@/components/EmptyState";
import FormError from "@/components/FormError";
import LoadState from "@/components/LoadState";
import PageHeader from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { homeFor } from "@/lib/roles";
import useMaterials from "@/pages/subjects/useMaterials";
import TopicDialog from "./TopicDialog";
import TopicTable from "./TopicTable";
import useTopicMutation from "./useTopicMutation";

function Topics() {
    const user = useUser();
    const { subjectId = "" } = useParams();
    const { t } = useTranslation();
    const list = useRef<HTMLDivElement>(null);
    const subjects = useQuery({ queryKey: ["subjects"], queryFn: getSubjects });
    const { data, isError, refetch } = useMaterials(subjectId);
    const confirmation = useTopicMutation(confirmTopics);

    const page = homeFor(user.role) + "/subjects";
    const subject = subjects.data?.find((s) => s.id === subjectId);

    if (subjects.data && !subject) {
        return <Navigate to={page} replace />;
    }
    if (!subject || !data) {
        return (
            <LoadState
                failed={subjects.isError || isError}
                onRetry={() => {
                    subjects.refetch();
                    refetch();
                }}
            />
        );
    }

    const fresh = data.topics.filter((topic) => topic.status === "suggested");
    const confirmed = data.topics.filter((topic) => topic.status === "confirmed");
    const tabs = { all: [...fresh, ...confirmed], new: fresh, confirmed };
    const sources = data.files
        .map(({ id, file_name }) => ({
            file: file_name,
            count: fresh.filter((topic) => topic.source_material_id === id).length,
        }))
        .filter(({ count }) => count > 0);

    // The pressed button can disappear with its topic, then the keyboard goes on from the list.
    function focusList() {
        list.current?.focus({ preventScroll: true });
    }

    function confirm(topics: Topic[]) {
        confirmation.mutate(topics, { onSuccess: focusList, onError: () => refetch() });
    }

    return (
        <>
            <nav
                aria-label={t("topics.path")}
                className="-mt-3 flex min-h-10 flex-wrap items-center gap-2 text-[13px] text-muted-foreground"
            >
                <Link to={page + "/" + subjectId} className="font-medium hover:text-foreground">
                    {t("menu.subjects")}
                </Link>
                <span aria-hidden>/</span>
                <span className="wrap-anywhere">{subject.name}</span>
            </nav>
            <PageHeader
                title={t("topics.title", { name: subject.name })}
                subtitle={t("topics.subtitle")}
            >
                <div className="flex flex-wrap gap-3">
                    <TopicDialog onSave={(values) => createTopic(subjectId, values)}>
                        <Button variant="outline" className="h-10 gap-2 px-4">
                            <Plus />
                            {t("topics.add")}
                        </Button>
                    </TopicDialog>
                    {fresh.length > 0 && (
                        <Button
                            className="h-10 gap-2 px-4"
                            disabled={confirmation.isPending}
                            onClick={() => confirm(fresh)}
                        >
                            <Check />
                            {t("topics.confirmNew")}
                        </Button>
                    )}
                </div>
            </PageHeader>
            {confirmation.isError && (
                <div className="mb-4">
                    <FormError error="errors.server" />
                </div>
            )}
            {sources.length > 0 && (
                <p className="mb-4 flex gap-2.5 rounded-lg bg-status-yellow-bg px-4 py-3 text-[13px] leading-5 wrap-anywhere text-status-yellow-text">
                    <CircleAlert className="mt-0.5 size-4 shrink-0 text-status-yellow" />
                    {sources.map((source) => t("topics.fromFile", source)).join(" ")}{" "}
                    {t("topics.check")}
                </p>
            )}
            <div ref={list} tabIndex={-1} className="outline-none">
                {tabs.all.length === 0 ? (
                    <EmptyState icon={ListChecks} title="topics.empty" text="topics.emptyText" />
                ) : (
                    <Tabs defaultValue="all">
                        <TabsList>
                            {Object.entries(tabs).map(([tab, topics]) => (
                                <TabsTrigger key={tab} value={tab}>
                                    {t("topics.tab_" + tab)}{" "}
                                    <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium">
                                        {topics.length}
                                    </span>
                                </TabsTrigger>
                            ))}
                        </TabsList>
                        {Object.entries(tabs).map(([tab, topics]) => (
                            <TabsContent key={tab} value={tab}>
                                <TopicTable
                                    topics={topics}
                                    files={data.files}
                                    disabled={confirmation.isPending}
                                    onConfirm={(topic) => confirm([topic])}
                                    focusList={focusList}
                                />
                            </TabsContent>
                        ))}
                    </Tabs>
                )}
            </div>
        </>
    );
}

export default Topics;
