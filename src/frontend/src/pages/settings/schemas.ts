import { z } from "zod";

const name = z.string().trim().min(1, "errors.required").max(100, "errors.tooLong");

export const settingsSchema = z.object({
    full_name: name,
    report_language: z.enum(["ru", "en"]),
    // Only an organization administrator has these fields in the form.
    organization: z
        .object({
            name,
            type: z.enum(["tutoring_center", "language_school", "online_school", "other"]),
            student_pause_seconds: z
                .number("settings.pauseRange")
                .min(1, "settings.pauseRange")
                .max(60, "settings.pauseRange"),
        })
        .optional(),
});

export type SettingsValues = z.infer<typeof settingsSchema>;

export const reportLanguages = { ru: "invite.ru", en: "invite.en" };

export const organizationTypes = {
    tutoring_center: "settings.tutoring_center",
    language_school: "settings.language_school",
    online_school: "settings.online_school",
    other: "settings.other",
};
