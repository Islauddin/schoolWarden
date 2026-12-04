import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { LangToggle } from "../components/LangToggle";
import { LogoMark, Wordmark } from "../components/Logo";
import { Button, ErrorNote, Icon, cx } from "../components/ui";
import { supabase } from "../lib/supabase";

const RESEND_SECONDS = 30;

export default function Login() {
  const { t } = useTranslation();
  const [phone, setPhone] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  const digits = phone.replace(/\D/g, "").slice(-10);

  async function send(e?: FormEvent) {
    e?.preventDefault();
    if (digits.length !== 10) return setError(t("login.badPhone"));
    setBusy(true);
    setError(null);
    // Invite-only: the school office creates every login, so unknown numbers are refused.
    const { error } = await supabase.auth.signInWithOtp({ phone: `+91${digits}`, options: { shouldCreateUser: false } });
    setBusy(false);
    if (error) return setError(/signup|not found|not allowed/i.test(error.message) ? t("login.unknownPhone") : error.message);
    setSentTo(digits);
    setCode("");
    setWait(RESEND_SECONDS);
    setTimeout(() => codeRef.current?.focus(), 50);
  }

  async function verify(token: string) {
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.verifyOtp({ phone: `+91${sentTo}`, token, type: "sms" });
    setBusy(false);
    if (error) {
      setError(t("login.badCode"));
      setCode("");
    }
    // On success the auth listener moves the app to the user's home screen.
  }

  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <header className="flex flex-col gap-5 rounded-b-[28px] bg-brand px-7 pb-10 pt-12 text-white lg:w-[46%] lg:justify-between lg:rounded-none lg:p-16">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <LogoMark size={38} onDark />
            <Wordmark className="text-[24px]" />
          </div>
          <LangToggle onDark />
        </div>
        <div className="flex flex-col gap-2">
          <h1 className="m-0 text-[28px] font-extrabold leading-tight lg:text-[40px]">{t("login.welcome")}</h1>
          <p className="m-0 text-[15px] text-brand-muted lg:text-[18px]">{t("brand.tagline")}</p>
        </div>
        <div className="hidden gap-4 lg:grid lg:grid-cols-3">
          {(["watch", "rise", "pay"] as const).map((k) => (
            <div key={k} className="flex flex-col gap-1 rounded-2xl bg-white/8 p-4">
              <div className="text-[17px] font-extrabold text-marigold">{t(`brand.${k}`)}</div>
              <div className="text-[13px] leading-relaxed text-brand-soft">{t(`brand.${k}Text`)}</div>
            </div>
          ))}
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-7 py-8 lg:justify-center">
        <div className="flex flex-col gap-1.5">
          <h2 className="m-0 text-[20px] font-extrabold">{t("login.title")}</h2>
          <p className="m-0 text-[14px] leading-relaxed text-muted">{t("login.help")}</p>
        </div>

        <form onSubmit={send} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <label htmlFor="phone" className="text-[13px] font-bold text-muted">
              {t("login.phone")}
            </label>
            <div className="flex h-14 items-center gap-2.5 rounded-[14px] border-[1.5px] border-brand bg-white px-4">
              <span className="text-[17px] font-bold">+91</span>
              <span className="h-6 w-px bg-line" />
              <input
                id="phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                placeholder="98765 43210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="num min-w-0 flex-1 bg-transparent text-[17px] font-semibold outline-none"
              />
            </div>
          </div>
          {!sentTo && (
            <Button type="submit" size="lg" busy={busy}>
              {t("login.send")}
            </Button>
          )}
        </form>

        {sentTo && (
          <div className="flex flex-col gap-2.5 pt-1">
            <label htmlFor="otp" className="text-[13px] font-bold text-muted">
              {t("login.enterCode")}
            </label>
            <div className="relative">
              <div className="grid grid-cols-6 gap-2" aria-hidden="true">
                {Array.from({ length: 6 }, (_, i) => (
                  <div
                    key={i}
                    className={cx(
                      "flex h-[52px] items-center justify-center rounded-xl border-[1.5px] bg-white text-[22px] font-extrabold",
                      i === code.length ? "border-brand" : "border-line",
                    )}
                  >
                    {code[i] ?? ""}
                  </div>
                ))}
              </div>
              <input
                ref={codeRef}
                id="otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                disabled={busy}
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, "").slice(0, 6);
                  setCode(v);
                  if (v.length === 6) verify(v);
                }}
                className="absolute inset-0 h-full w-full cursor-text opacity-0"
              />
            </div>
            <div className="text-[13px] text-muted">
              {t("login.sentTo", { phone: `+91 ${sentTo.slice(0, 5)} ${sentTo.slice(5)}` })} ·{" "}
              {wait > 0 ? (
                <span className="font-bold">{t("login.resendIn", { s: wait })}</span>
              ) : (
                <button type="button" onClick={() => send()} className="font-bold text-brand underline">
                  {t("login.resend")}
                </button>
              )}{" "}
              ·{" "}
              <button type="button" onClick={() => setSentTo(null)} className="font-bold text-brand underline">
                {t("login.changeNumber")}
              </button>
            </div>
          </div>
        )}

        {error && <ErrorNote error={error} />}

        <div className="mt-auto flex items-start gap-2.5 rounded-[14px] border border-line bg-white p-3.5 lg:mt-6">
          <Icon name="lock" className="mt-0.5 shrink-0 text-brand" />
          <p className="m-0 text-[12.5px] leading-relaxed text-muted">{t("login.privacy")}</p>
        </div>
      </div>
    </div>
  );
}
