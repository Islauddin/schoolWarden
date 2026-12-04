import { useTranslation } from "react-i18next";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { homeFor, useAuth, type Role } from "./auth";
import Consent from "./pages/Consent";
import Login from "./pages/Login";
import More from "./pages/More";
import { Gate, OfficeHome, OfficeLayout } from "./pages/Simple";
import ParentAttendance from "./pages/parent/ParentAttendance";
import ParentHome from "./pages/parent/ParentHome";
import ParentLayout from "./pages/parent/ParentLayout";
import ParentLeave from "./pages/parent/ParentLeave";
import ParentMarks from "./pages/parent/ParentMarks";
import Performance from "./pages/principal/Performance";
import PrincipalDashboard from "./pages/principal/PrincipalDashboard";
import PrincipalLayout from "./pages/principal/PrincipalLayout";
import LeaveApprovals from "./pages/teacher/LeaveApprovals";
import MarksEntry from "./pages/teacher/MarksEntry";
import MarksHome from "./pages/teacher/MarksList";
import Register from "./pages/teacher/Register";
import TeacherHome from "./pages/teacher/TeacherHome";
import TeacherLayout from "./pages/teacher/TeacherLayout";

export default function App() {
  const { session, me, meError } = useAuth();
  const { t } = useTranslation();

  if (session === undefined) return <Gate />;
  if (!session) return <Login />;
  if (meError) return <Gate problem={/profile/i.test(meError) ? t("gate.noProfile") : meError} />;
  if (!me) return <Gate />;
  if (me.roles.includes("parent") && me.children.some((c) => !c.consent_given)) return <Consent />;

  const has = (r: Role) => me.roles.includes(r);
  return (
    <BrowserRouter>
      <Routes>
        {has("parent") && (
          <Route path="/parent" element={<ParentLayout />}>
            <Route index element={<ParentHome />} />
            <Route path="attendance" element={<ParentAttendance />} />
            <Route path="marks" element={<ParentMarks />} />
            <Route path="leave" element={<ParentLeave />} />
            <Route path="more" element={<More />} />
          </Route>
        )}
        {has("teacher") && (
          <Route path="/teacher" element={<TeacherLayout />}>
            <Route index element={<TeacherHome />} />
            <Route path="register" element={<Register />} />
            <Route path="marks" element={<MarksHome />} />
            <Route path="marks/:examId/:sectionId/:subjectId" element={<MarksEntry />} />
            <Route path="leave" element={<LeaveApprovals />} />
            <Route path="more" element={<More />} />
          </Route>
        )}
        {has("principal") && (
          <Route path="/principal" element={<PrincipalLayout />}>
            <Route index element={<PrincipalDashboard />} />
            <Route path="performance" element={<Performance />} />
            <Route path="leave" element={<LeaveApprovals />} />
            <Route path="more" element={<More />} />
          </Route>
        )}
        {has("accountant") && (
          <Route path="/office" element={<OfficeLayout />}>
            <Route index element={<OfficeHome />} />
            <Route path="more" element={<More />} />
          </Route>
        )}
        <Route path="/no-access" element={<Gate problem={t("gate.noRole")} />} />
        <Route path="*" element={<Navigate to={homeFor(me.roles)} replace />} />
      </Routes>
    </BrowserRouter>
  );
}
