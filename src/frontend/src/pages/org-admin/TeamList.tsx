import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { getTeam } from "@/api/team";
import { useMe } from "@/auth/auth-context";
import Badge from "@/components/Badge";
import LoadState from "@/components/LoadState";
import Person from "@/components/Person";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";

function TeamList() {
    const { user } = useMe();
    const { t } = useTranslation();
    const team = useQuery({ queryKey: ["team"], queryFn: getTeam });

    if (!team.data) {
        return <LoadState failed={team.isError} onRetry={() => team.refetch()} />;
    }

    // The API returns every account of the organization, students and parents included.
    const staff = team.data.filter((m) => m.role === "org_admin" || m.role === "teacher");

    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>{t("team.teacher")}</TableHead>
                    <TableHead className="hidden w-[36%] lg:table-cell">{t("team.role")}</TableHead>
                    <TableHead className="w-32 lg:w-[34%]">{t("team.status")}</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {staff.map((member) => (
                    <TableRow key={member.id}>
                        <TableCell>
                            <Person
                                name={member.full_name}
                                note={member.email}
                                isMe={member.id === user?.id}
                            >
                                <p className="text-xs lg:hidden">{t("roles." + member.role)}</p>
                            </Person>
                        </TableCell>
                        <TableCell className="hidden lg:table-cell">
                            {t("roles." + member.role)}
                        </TableCell>
                        <TableCell>
                            <Badge color={member.status === "active" ? "green" : "gray"}>
                                {t("team." + member.status)}
                            </Badge>
                        </TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );
}

export default TeamList;
