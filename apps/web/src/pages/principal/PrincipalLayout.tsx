import { useTranslation } from "react-i18next";
import { Shell } from "../../components/Shell";

export default function PrincipalLayout() {
  const { t } = useTranslation();
  return (
    <Shell
      base="/principal"
      wide
      nav={[
        { to: "/principal", label: t("nav.dashboard"), icon: "dashboard", end: true },
        { to: "/principal/performance", label: t("nav.performance"), icon: "trend" },
        { to: "/principal/leave", label: t("nav.leave"), icon: "inbox" },
      ]}
    />
  );
}
