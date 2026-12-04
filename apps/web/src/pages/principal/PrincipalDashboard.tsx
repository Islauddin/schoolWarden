import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useMe } from "../../auth";
import { Button, Card, ErrorNote, Loading, cx } from "../../components/ui";
import { api } from "../../lib/api";
import { addDays, fmt, isoDow, greetingKey } from "../../lib/dates";
import { currentSections } from "../../lib/school";
import { must, supabase } from "../../lib/supabase";
import { useLoad } from "../../lib/useLoad";

interface EditReq {
  id: string;
  new_score: number | null;
  new_is_absent: boolean;
  reason: string;
  profiles: { full_name: string } | null;
  marks: {
    score: number | null;
    is_absent: boolean;
    students: { full_name: string } | null;
    assessments: { max_marks: number; subjects: { name: string } | null; exams: { name: string } | null } | null;
  } | null;
}

export default function PrincipalDashboard() {
  const me = useMe();
  const { t, i18n } = useTranslation();
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const monday = addDays(me.today, 1 - isoDow(me.today));
  const lookback = addDays(me.today, -21);

  const { data, error, loading, reload } = useLoad(async () => {
    const [sections, enrolled, recent, alerts, edits, leave] = await Promise.all([
      currentSections(),
      supabase.from("enrollments").select("section_id, students!inner(status)").eq("students.status", "active"),
      supabase.from("attendance").select("student_id, section_id, date, status").gte("date", lookback).lte("date", me.today),
      supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("template", "absent_alert")
        .eq("payload->>date", me.today),
      supabase
        .from("mark_edit_requests")
        .select(
          "id, new_score, new_is_absent, reason, profiles!mark_edit_requests_requested_by_fkey(full_name), marks(score, is_absent, students(full_name), assessments(max_marks, subjects(name), exams(name)))",
        )
        .eq("status", "pending")
        .order("created_at"),
      supabase.from("leave_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    ]);
    const att = must(recent);

    // Children absent on each of their most recent N marked days (N = school setting).
    const byStudent = new Map<string, { date: string; status: string }[]>();
    for (const a of att) byStudent.set(a.student_id, [...(byStudent.get(a.student_id) ?? []), a]);
    const streaks = [...byStudent]
      .map(([id, days]) => {
        const sorted = days.sort((x, y) => y.date.localeCompare(x.date));
        const n = sorted.findIndex((d) => d.status !== "absent");
        return { id, n: n === -1 ? sorted.length : n, section: att.find((a) => a.student_id === id)!.section_id };
      })
      .filter((s) => s.n >= me.settings.chronic_absence_days);
    const names = streaks.length
      ? new Map(must(await supabase.from("students").select("id, full_name").in("id", streaks.map((s) => s.id))).map((s) => [s.id, s.full_name]))
      : new Map();

    return {
      sections,
      enrolled: must(enrolled) as { section_id: string }[],
      att,
      alerts: alerts.count ?? 0,
      edits: must(edits) as unknown as EditReq[],
      pendingLeave: leave.count ?? 0,
      chronic: streaks.map((s) => ({ ...s, name: names.get(s.id) as string })),
    };
  }, [me.today]);

  async function decide(id: string, approve: boolean) {
    setBusy(id + approve);
    setActionError(null);
    try {
      await api(`/mark-edit-requests/${id}/decision`, { body: { approve } });
      reload();
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const greeting = t(greetingKey(me.timezone), { name: me.full_name.split(" ")[0] });

  const today = data?.att.filter((a) => a.date === me.today) ?? [];
  const present = today.filter((a) => a.status === "present").length;
  const registersIn = new Set(today.map((a) => a.section_id));
  const label = new Map(data?.sections.map((s) => [s.id, s.label]));
  const week = data?.sections.map((s) => {
    const rows = data.att.filter((a) => a.section_id === s.id && a.date >= monday);
    const marked = rows.filter((a) => a.status !== "leave");
    return { ...s, pct: marked.length ? (100 * marked.filter((a) => a.status === "present").length) / marked.length : null };
  });
  const notIn = data?.sections.filter((s) => !registersIn.has(s.id)) ?? [];
  const closed = me.settings.weekly_offs.includes(isoDow(me.today));

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h1 className="m-0 text-[26px] font-extrabold">{greeting}</h1>
          <div className="text-[14px] text-muted">{fmt(me.today, i18n.language, { weekday: "long", day: "numeric", month: "long" })}</div>
        </div>
      </div>

      {error && <ErrorNote error={error} onRetry={reload} />}
      {loading && !data && <Loading />}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            <BigStat
              label={t("dash.presentToday")}
              value={today.length ? `${Math.round((100 * present) / today.length)}%` : "–"}
              sub={t("dash.registersIn", { n: registersIn.size, total: data.sections.length, p: present, all: today.length })}
            />
            <BigStat
              label={t("dash.absentAlerts")}
              value={data.alerts}
              sub={data.chronic.length ? t("dash.chronicCount", { count: data.chronic.length, n: me.settings.chronic_absence_days }) : t("dash.noChronic")}
              subTone={data.chronic.length ? "a" : undefined}
            />
            <BigStat label={t("dash.waiting")} value={data.edits.length} sub={t("dash.markEdits")} />
            <BigStat
              label={t("dash.leavePending")}
              value={data.pendingLeave}
              sub={
                <Link to="/principal/leave" className="font-bold text-brand no-underline">
                  {t("common.open")}
                </Link>
              }
            />
          </div>

          <div className="grid gap-3.5 lg:grid-cols-2">
            <Card as="section" className="flex flex-col gap-3.5 p-5">
              <h2 className="m-0 text-[17px] font-extrabold">{t("dash.weekByClass")}</h2>
              {week?.map((c) => (
                <div key={c.id} className="flex items-center gap-3 text-[14px]">
                  <div className="w-10 font-extrabold">{c.label}</div>
                  <div className="h-2.5 flex-1 rounded-full bg-track">
                    <div
                      className={cx("h-2.5 rounded-full", c.pct !== null && c.pct < 85 ? "bg-marigold" : "bg-brand")}
                      style={{ width: `${c.pct ?? 0}%` }}
                    />
                  </div>
                  <div className="num w-12 text-right font-extrabold">{c.pct === null ? "–" : `${Math.round(c.pct)}%`}</div>
                </div>
              ))}
            </Card>

            <Card as="section" className="flex flex-col gap-3 p-5">
              <h2 className="m-0 text-[17px] font-extrabold">{t("dash.attention")}</h2>
              {data.chronic.map((c) => (
                <Item key={c.id} tone="a">
                  <b>{label.get(c.section)}</b> · {t("dash.chronicItem", { name: c.name, n: c.n })}
                </Item>
              ))}
              {!closed && notIn.length > 0 && (
                <Item tone="m">{t("dash.notIn", { list: notIn.map((s) => s.label).join(", ") })}</Item>
              )}
              {week
                ?.filter((c) => c.pct !== null && c.pct < 85)
                .map((c) => (
                  <Item key={c.id} tone="m">
                    <b>{c.label}</b> · {t("dash.lowWeek", { pct: Math.round(c.pct!) })}
                  </Item>
                ))}
              {data.chronic.length === 0 && (closed || notIn.length === 0) && !week?.some((c) => c.pct !== null && c.pct < 85) && (
                <div className="text-[14px] text-muted">{t("dash.allClear")}</div>
              )}
            </Card>
          </div>

          <Card as="section" className="flex flex-col gap-3 p-5">
            <h2 className="m-0 text-[17px] font-extrabold">{t("dash.markEditTitle")}</h2>
            {actionError && <ErrorNote error={actionError} />}
            {data.edits.length === 0 && <div className="text-[14px] text-muted">{t("dash.noEdits")}</div>}
            {data.edits.map((r) => {
              const m = r.marks;
              const old = m?.is_absent ? t("marks.ab") : Number(m?.score);
              const neu = r.new_is_absent ? t("marks.ab") : Number(r.new_score);
              return (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-paper p-3 text-[14px]">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <div>
                      {t("dash.editAsk", {
                        teacher: r.profiles?.full_name,
                        student: m?.students?.full_name,
                        subject: m?.assessments?.subjects?.name,
                        exam: m?.assessments?.exams?.name,
                      })}{" "}
                      <b className="num">
                        {old} → {neu}
                      </b>
                    </div>
                    <div className="text-[13px] text-muted">“{r.reason}”</div>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <Button size="sm" variant="outline" busy={busy === r.id + false} onClick={() => decide(r.id, false)}>
                      {t("approve.reject")}
                    </Button>
                    <Button size="sm" busy={busy === r.id + true} onClick={() => decide(r.id, true)}>
                      {t("approve.approve")}
                    </Button>
                  </div>
                </div>
              );
            })}
          </Card>
        </>
      )}
    </>
  );
}

function BigStat({ label, value, sub, subTone }: { label: string; value: React.ReactNode; sub: React.ReactNode; subTone?: "a" }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-2xl border border-line bg-white p-[18px]">
      <div className="text-[13px] font-semibold text-muted">{label}</div>
      <div className="num text-[30px] font-extrabold leading-tight">{value}</div>
      <div className={cx("text-[13px]", subTone === "a" ? "font-bold text-a-fg" : "text-muted")}>{sub}</div>
    </div>
  );
}

function Item({ tone, children }: { tone: "a" | "m"; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 text-[14px] leading-snug">
      <span className={cx("mt-1.5 h-2 w-2 shrink-0 rounded-full", tone === "a" ? "bg-a-solid" : "bg-marigold-dark")} />
      <div>{children}</div>
    </div>
  );
}
