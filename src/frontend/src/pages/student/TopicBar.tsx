import { statusFills } from "@/lib/status";
import type { countTopics } from "@/pages/student-card/topicMap";

type Props = {
    counts: ReturnType<typeof countTopics>;
};

function TopicBar({ counts }: Props) {
    return (
        <div aria-hidden className="flex h-1.5 gap-1">
            {counts.map(
                ({ status, count }) =>
                    count > 0 && (
                        <span
                            key={status}
                            className={"rounded-full " + statusFills[status]}
                            style={{ flexGrow: count }}
                        />
                    )
            )}
        </div>
    );
}

export default TopicBar;
