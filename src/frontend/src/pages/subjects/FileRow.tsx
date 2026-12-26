import type { ReactNode } from "react";
import { FileText } from "lucide-react";
import { TableCell, TableRow } from "@/components/ui/table";
import { fileType, formatSize } from "@/lib/files";

type Props = {
    name: string;
    size: number;
    uploaded: string;
    status: ReactNode;
    action?: ReactNode;
    children?: ReactNode;
};

function FileRow({ name, size, uploaded, status, action, children }: Props) {
    const details = [fileType(name), formatSize(size), uploaded];

    return (
        <TableRow>
            <TableCell>
                <div className="flex items-center gap-3">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                        <FileText className="size-4" />
                    </span>
                    <div className="min-w-0 grow">
                        <p className="font-medium wrap-anywhere text-foreground">{name}</p>
                        {children}
                        <div className="@3xl:hidden">
                            <p className="mt-0.5 mb-1.5 text-xs text-muted-foreground">
                                {details.join(" · ")}
                            </p>
                            {status}
                        </div>
                    </div>
                </div>
            </TableCell>
            {details.map((detail, i) => (
                <TableCell key={i} className="hidden @3xl:table-cell">
                    {detail}
                </TableCell>
            ))}
            <TableCell className="hidden @3xl:table-cell">{status}</TableCell>
            <TableCell className="pl-0 text-right">{action}</TableCell>
        </TableRow>
    );
}

export default FileRow;
