import { useTranslation } from "react-i18next";
import { useAuth } from "../auth";
import { LogoMark } from "../components/Logo";
import { Shell } from "../components/Shell";
import { Button, Card, ErrorNote, Icon, Loading, PageTitle } from "../components/ui";

/** Accountant: fees arrive in Phase 2; the login and shell are ready now. */
export function OfficeLayout() {
  const { t } = useTranslation();
  return <Shell base="/office" wide nav={[{ to: "/office", label: t("nav.fees"), icon: "rupee", end: true }]} />;
}

export function OfficeHome() {
  const { t } = useTranslation();
  return (
    <>
      <PageTitle title={t("nav.fees")} />
      <Card className="flex items-start gap-3">
        <Icon name="rupee" className="mt-0.5 shrink-0 text-brand" />
        <div className="flex flex-col gap-1">
          <div className="text-[16px] font-extrabold">{t("office.soonTitle")}</div>
          <div className="text-[14px] leading-relaxed text-muted">{t("office.soon")}</div>
        </div>
      </Card>
    </>
  );
}

/** Shown while the session or /me is loading, or when this login has no SchoolWarden profile. */
export function Gate({ problem }: { problem?: string | null }) {
  const { signOut } = useAuth();
  const { t } = useTranslation();
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-5 px-6 text-center">
      <LogoMark size={56} />
      {problem ? (
        <>
          <ErrorNote error={problem} />
          <Button variant="outline" onClick={signOut}>
            {t("more.signOut")}
          </Button>
        </>
      ) : (
        <Loading />
      )}
    </div>
  );
}
