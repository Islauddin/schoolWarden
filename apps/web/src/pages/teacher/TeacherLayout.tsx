import { useTranslation } from "react-i18next";
import { useMe } from "../../auth";
import { Shell, type NavItem } from "../../components/Shell";

export default function TeacherLayout() {
  const me = useMe();
  const { t } = useTranslation();
  const classTeacher = me.class_teacher_of.length > 0;
  const nav: NavItem[] = [
    { to: "/teacher", label: t("nav.home"), icon: "home", end: true },
    ...(classTeacher ? [{ to: "/teacher/register", label: t("nav.register"), icon: "register" } as const] : []),
    { to: "/teacher/marks", label: t("nav.marks"), icon: "marks" },
    ...(classTeacher ? [{ to: "/teacher/leave", label: t("nav.leave"), icon: "inbox" } as const] : []),
  ];
  return <Shell base="/teacher" nav={nav} />;
}
