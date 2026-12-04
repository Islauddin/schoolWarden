import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useAuth, useMe, type Role } from "../auth";
import { LangToggle } from "../components/LangToggle";
import { Button, Card, Icon, PageTitle } from "../components/ui";

const ROLE_HOME: Partial<Record<Role, string>> = {
  principal: "/principal",
  teacher: "/teacher",
  accountant: "/office",
  parent: "/parent",
};

export default function More() {
  const me = useMe();
  const { signOut } = useAuth();
  const { t } = useTranslation();
  const switchable = me.roles.filter((r) => ROLE_HOME[r]);

  return (
    <>
      <PageTitle title={t("nav.more")} />
      <Card className="flex flex-col gap-1">
        <div className="text-[18px] font-extrabold">{me.full_name}</div>
        <div className="num text-[14px] text-muted">+{me.phone}</div>
        <div className="text-[14px] text-muted">
          {me.school_name} · {me.roles.map((r) => t(`role.${r}`)).join(", ")}
        </div>
      </Card>

      <Card className="flex items-center justify-between gap-3">
        <div className="text-[15px] font-bold">{t("more.language")}</div>
        <LangToggle />
      </Card>

      {switchable.length > 1 && (
        <Card className="flex flex-col gap-2">
          <div className="text-[15px] font-bold">{t("more.switchRole")}</div>
          <div className="flex flex-wrap gap-2">
            {switchable.map((r) => (
              <Link key={r} to={ROLE_HOME[r]!} className="rounded-xl bg-brand-soft px-3.5 py-2.5 text-[14px] font-extrabold text-brand-dark">
                {t(`role.${r}`)}
              </Link>
            ))}
          </div>
        </Card>
      )}

      <Button variant="outline" onClick={signOut} className="mt-2">
        <Icon name="logout" />
        {t("more.signOut")}
      </Button>
    </>
  );
}
