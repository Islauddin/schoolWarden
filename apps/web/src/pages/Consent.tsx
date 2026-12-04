import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth, useMe } from "../auth";
import { LangToggle } from "../components/LangToggle";
import { LogoMark } from "../components/Logo";
import { Button, Card, ErrorNote, Icon } from "../components/ui";
import { must, supabase } from "../lib/supabase";

export const CONSENT_VERSION = "v1";

/** First sign-in for a parent: DPDP Act consent before the child's data is shown. */
export default function Consent() {
  const me = useMe();
  const { refreshMe, signOut } = useAuth();
  const { t, i18n } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const names = new Intl.ListFormat(i18n.language === "hi" ? "hi-IN" : "en-IN", { type: "conjunction" }).format(
    me.children.map((c) => c.full_name.split(" ")[0]),
  );

  async function agree() {
    setBusy(true);
    setError(null);
    try {
      must(
        await supabase
          .from("parent_student")
          .update({ consent_given_at: new Date().toISOString(), consent_version: CONSENT_VERSION })
          .eq("parent_id", me.id)
          .is("consent_given_at", null),
      );
      await refreshMe();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col gap-5 px-5 py-8">
      <div className="flex items-center justify-between">
        <LogoMark size={40} />
        <LangToggle />
      </div>
      <div className="flex flex-col gap-1.5">
        <h1 className="m-0 text-[24px] font-extrabold leading-tight">{t("consent.title", { name: me.full_name.split(" ")[0] })}</h1>
        <p className="m-0 text-[15px] leading-relaxed text-muted">{t("consent.intro", { school: me.school_name, names })}</p>
      </div>
      <Card className="flex flex-col gap-3">
        {(["what", "why", "who", "rights"] as const).map((k) => (
          <div key={k} className="flex gap-3">
            <Icon name="shield" className="mt-0.5 shrink-0 text-brand" />
            <div className="flex flex-col gap-0.5">
              <div className="text-[15px] font-extrabold">{t(`consent.${k}Title`)}</div>
              <div className="text-[14px] leading-relaxed text-muted">{t(`consent.${k}`)}</div>
            </div>
          </div>
        ))}
      </Card>
      {error && <ErrorNote error={error} />}
      <div className="mt-auto flex flex-col gap-2.5">
        <Button size="lg" busy={busy} onClick={agree}>
          {t("consent.agree")}
        </Button>
        <Button variant="ghost" onClick={signOut}>
          {t("consent.notNow")}
        </Button>
      </div>
    </div>
  );
}
