import { useQuery } from "@tanstack/react-query";
import { getOrganization } from "@/api/organization";

function useOrganization() {
    return useQuery({ queryKey: ["organization"], queryFn: getOrganization });
}

export default useOrganization;
