import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Card, Empty, ErrorNote, Loading, PageTitle, Pill } from "../../components/ui";
import { api } from "../../lib/api";
import { fmt } from "../../lib/dates";
import { must, supabase } from "../../lib/supabase";
import { useLoad } from "../../lib/useLoad";

interface Req {
  id: string;
  from_date: string;
  to_date: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  students: { full_name: string } | null;
}

/** Class teacher (or principal): approve or reject leave; approval pre-marks those days as leave. */
export default function LeaveApprovals() {
  const { t, i18n } = useTranslation();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data, error: loadError, loading, reload } = useLoad(
    async () =>
      must(
        await supabase
          .from("leave_requests")
          .select("id, from_date, to_date, reason, status, students(full_name)")
          .order("created_at", { ascending: false })
          .limit(40),
      ) as unknown as Req[],
    [],
  );

  async function decide(id: string, approve: boolean) {
    setBusy(id + approve);
    setError(null);
    try {
      await api(`/leave-requests/${id}/decision`, { body: { approve } });
      reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const d = (day: string) => fmt(day, i18n.language, { weekday: "short", day: "numeric", month: "short" });
  const pending = data?.filter((r) => r.status === "pending") ?? [];
  const decided = data?.filter((r) => r.status !== "pending") ?? [];

  return (
    <>
      <PageTitle title={t("approve.leaveTitle")} sub={t("approve.leaveHint")} />
      {loadError && <ErrorNote error={loadError} onRetry={reload} />}
      {error && <ErrorNote error={error} />}
      {loading && !data && <Loading />}
      {data && pending.length === 0 && <Empty>{t("approve.nonePending")}</Empty>}
      {pending.map((r) => (
        <Card key={r.id} className="flex flex-col gap-3">
          <div className="flex flex-col gap-0.5">
            <div className="text-[16px] font-extrabold">{r.students?.full_name}</div>
            <div className="text-[14px] font-semibold">{r.from_date === r.to_date ? d(r.from_date) : `${d(r.from_date)} – ${d(r.to_date)}`}</div>
            <div className="text-[14px] text-muted">{r.reason}</div>
          </div>
          <div className="flex gap-2.5">
            <Button variant="outline" className="flex-1" busy={busy === r.id + false} onClick={() => decide(r.id, false)}>
              {t("approve.reject")}
            </Button>
            <Button className="flex-1" busy={busy === r.id + true} onClick={() => decide(r.id, true)}>
              {t("approve.approve")}
            </Button>
          </div>
        </Card>
      ))}

      {decided.length > 0 && <h2 className="m-0 mt-2 text-[16px] font-extrabold">{t("approve.recent")}</h2>}
      {decided.map((r) => (
        <Card key={r.id} className="flex items-center justify-between gap-3 py-3">
          <div className="flex min-w-0 flex-col">
            <span className="text-[15px] font-bold">{r.students?.full_name}</span>
            <span className="text-[13px] text-muted">{r.from_date === r.to_date ? d(r.from_date) : `${d(r.from_date)} – ${d(r.to_date)}`}</span>
          </div>
          <Pill tone={r.status === "approved" ? "p" : "a"}>{t(`leave.status.${r.status}`)}</Pill>
        </Card>
      ))}
    </>
  );
}
