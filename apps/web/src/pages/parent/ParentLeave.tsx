import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useMe } from "../../auth";
import { Button, Card, Empty, ErrorNote, Field, Loading, Note, PageTitle, Pill, inputCls } from "../../components/ui";
import { api } from "../../lib/api";
import { addDays, fmt } from "../../lib/dates";
import { must, supabase } from "../../lib/supabase";
import { useLoad } from "../../lib/useLoad";
import { useChild } from "./ParentLayout";

const statusTone = { pending: "muted", approved: "p", rejected: "a" } as const;

export default function ParentLeave() {
  const me = useMe();
  const { child } = useChild();
  const { t, i18n } = useTranslation();
  const tomorrow = addDays(me.today, 1);
  const [from, setFrom] = useState(tomorrow);
  const [to, setTo] = useState(tomorrow);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const list = useLoad(
    async () =>
      must(
        await supabase
          .from("leave_requests")
          .select("id, from_date, to_date, reason, status, created_at")
          .eq("student_id", child.id)
          .order("created_at", { ascending: false })
          .limit(20),
      ),
    [child.id],
  );

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSent(false);
    if (to < from) return setError(t("leave.badRange"));
    if (reason.trim().length < 3) return setError(t("leave.needReason"));
    setBusy(true);
    try {
      await api("/leave-requests", { body: { student_id: child.id, from_date: from, to_date: to, reason: reason.trim() } });
      setReason("");
      setSent(true);
      list.reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const d = (day: string) => fmt(day, i18n.language, { day: "numeric", month: "short" });

  return (
    <>
      <PageTitle title={t("leave.title")} sub={child.full_name} />
      <Card as="section" className="flex flex-col gap-4">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("leave.from")} htmlFor="from">
              <input id="from" type="date" className={inputCls} min={me.today} value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label={t("leave.to")} htmlFor="to">
              <input id="to" type="date" className={inputCls} min={from} value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
          </div>
          <Field label={t("leave.reason")} htmlFor="reason">
            <textarea
              id="reason"
              rows={3}
              maxLength={500}
              placeholder={t("leave.reasonHint")}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className={`${inputCls} h-auto py-3`}
            />
          </Field>
          {error && <ErrorNote error={error} />}
          {sent && <Note tone="p">{t("leave.sent")}</Note>}
          <Button type="submit" size="lg" busy={busy}>
            {t("leave.send")}
          </Button>
        </form>
      </Card>

      <h2 className="m-0 mt-2 text-[16px] font-extrabold">{t("leave.history")}</h2>
      {list.loading && !list.data && <Loading />}
      {list.error && <ErrorNote error={list.error} onRetry={list.reload} />}
      {list.data?.length === 0 && <Empty>{t("leave.none")}</Empty>}
      {list.data?.map((r) => (
        <Card key={r.id} className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <div className="text-[15px] font-extrabold">
              {r.from_date === r.to_date ? d(r.from_date) : `${d(r.from_date)} – ${d(r.to_date)}`}
            </div>
            <div className="text-[13px] text-muted">{r.reason}</div>
          </div>
          <Pill tone={statusTone[r.status as keyof typeof statusTone]}>{t(`leave.status.${r.status}`)}</Pill>
        </Card>
      ))}
    </>
  );
}
