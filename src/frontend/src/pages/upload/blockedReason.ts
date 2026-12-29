import type { Student } from "@/api/students";
import { isAdult } from "@/lib/dates";

function blockedReason({ birth_date, consent_status }: Student): string {
    if (consent_status.processing === "revoked") {
        return "upload.blockedRevoked";
    }
    return isAdult(birth_date) ? "upload.blockedByStudent" : "upload.blockedByParent";
}

export default blockedReason;
