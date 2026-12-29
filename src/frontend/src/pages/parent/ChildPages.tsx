import { Outlet } from "react-router-dom";
import { Users } from "lucide-react";
import EmptyState from "@/components/EmptyState";
import LoadState from "@/components/LoadState";
import useChildren from "@/lib/useChildren";
import ChildTabs from "./ChildTabs";

function ChildPages() {
    const { children, child, failed, retry } = useChildren();

    if (!children) {
        return <LoadState failed={failed} onRetry={retry} />;
    }
    if (!child) {
        return <EmptyState icon={Users} title="parent.noChild" text="parent.noChildText" />;
    }

    return (
        <div className="@container">
            {children.length > 1 && <ChildTabs items={children} selected={child.id} />}
            {/* The key keeps the reports of one child from staying on the page of the other. */}
            <Outlet key={child.id} context={child} />
        </div>
    );
}

export default ChildPages;
