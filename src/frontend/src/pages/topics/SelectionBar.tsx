import { useTranslation } from "react-i18next";
import { Trash2 } from "lucide-react";
import type { Topic } from "@/api/topics";
import { Button } from "@/components/ui/button";
import DeleteTopics from "./DeleteTopics";
import MergeTopics from "./MergeTopics";

type Props = {
    topics: Topic[];
    onClear: () => void;
    focusList: () => void;
};

function SelectionBar({ topics, onClear, focusList }: Props) {
    const { t } = useTranslation();

    return (
        <div className="sticky top-2 z-10 mb-3 flex flex-wrap items-center gap-x-2 rounded-lg bg-slate-900 px-2 py-1 text-sm font-medium text-white md:px-5">
            <p role="status" className="px-3 py-2.5 md:mr-4 md:px-0">
                {t("topics.selected", { count: topics.length })}
            </p>
            <MergeTopics topics={topics} onMerged={onClear} onClose={focusList} />
            <DeleteTopics topics={topics} onClose={focusList}>
                <Button className="h-10 gap-2 bg-transparent px-3">
                    <Trash2 />
                    {t("common.delete")}
                </Button>
            </DeleteTopics>
            <Button
                className="h-10 bg-transparent px-3 text-[13px] font-normal text-slate-300 lg:ml-auto lg:px-0"
                onClick={() => {
                    onClear();
                    focusList();
                }}
            >
                {t("topics.clear")}
            </Button>
        </div>
    );
}

export default SelectionBar;
