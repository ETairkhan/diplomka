import type { ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import AuthProvider from "@/auth/AuthProvider";
import RequireAuth from "@/auth/RequireAuth";
import AppShell from "@/layout/AppShell";
import { menus } from "@/layout/menus";
import { homeFor } from "@/lib/roles";
import type { Role } from "@/lib/roles";
import Invite from "@/pages/auth/Invite";
import Login from "@/pages/auth/Login";
import Register from "@/pages/auth/Register";
import Consent from "@/pages/consent/Consent";
import ConsentSettings from "@/pages/consent/ConsentSettings";
import Lessons from "@/pages/lessons/Lessons";
import Team from "@/pages/org-admin/Team";
import Stub from "@/pages/Stub";
import StudentCard from "@/pages/student-card/StudentCard";
import Students from "@/pages/students/Students";
import Subjects from "@/pages/subjects/Subjects";
import Topics from "@/pages/topics/Topics";
import Upload from "@/pages/upload/Upload";

function cabinet(role: Role, pages?: ReactNode) {
    return (
        <Route element={<RequireAuth roles={[role]} />}>
            <Route path={homeFor(role)} element={<AppShell role={role} />}>
                <Route index element={<Navigate to={menus[role][0].path} replace />} />
                {pages}
                {menus[role].map((item) => (
                    <Route key={item.path} path={item.path} element={<Stub title={item.label} />} />
                ))}
            </Route>
        </Route>
    );
}

function App() {
    return (
        <AuthProvider>
            <Routes>
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />
                <Route path="/invite/:token" element={<Invite />} />
                <Route element={<RequireAuth roles={["parent", "student"]} />}>
                    <Route path="/consent/:studentId?" element={<Consent />} />
                </Route>
                {cabinet("system_admin")}
                {cabinet(
                    "org_admin",
                    <>
                        <Route path="students" element={<Students />} />
                        <Route path="subjects/:subjectId?" element={<Subjects />} />
                        <Route path="subjects/:subjectId/topics" element={<Topics />} />
                        <Route path="team" element={<Team />} />
                    </>
                )}
                {cabinet(
                    "teacher",
                    <>
                        <Route path="students" element={<Students />} />
                        <Route path="students/:studentId" element={<StudentCard />} />
                        <Route path="subjects/:subjectId?" element={<Subjects />} />
                        <Route path="subjects/:subjectId/topics" element={<Topics />} />
                        <Route path="lessons" element={<Lessons />} />
                        <Route
                            path="lessons/:lessonId"
                            element={<Stub title="studentCard.report" />}
                        />
                        <Route
                            path="lessons/:lessonId/transcript"
                            element={<Stub title="studentCard.transcript" />}
                        />
                        <Route path="upload" element={<Upload />} />
                    </>
                )}
                {cabinet(
                    "student",
                    <Route path="settings" element={<ConsentSettings title="menu.settings" />} />
                )}
                {cabinet(
                    "parent",
                    <Route
                        path="settings"
                        element={<ConsentSettings title="menu.settingsConsent" />}
                    />
                )}
                <Route path="*" element={<Navigate to="/login" replace />} />
            </Routes>
        </AuthProvider>
    );
}

export default App;
