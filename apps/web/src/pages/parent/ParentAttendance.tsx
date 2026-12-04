import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useMe } from "../../auth";
import { Button, ErrorNote, Icon, Loading, PageTitle, cx } from "../../components/ui";
import { api } from "../../lib/api";
import { addMonths, fmt, iso, isoDow, monthEnd, monthStart, parts } from "../../lib/dates";
import { must, supabase } from "../../lib/supabase";
import { useLoad } from "../../lib/useLoad";
import { useChild } from "./ParentLayout";

type Day = "P" | "A" | "L" | "H" | "S" | "-";

const dayLook: Record<Day, string> = {
  P: "bg-p-bg text-p-fg",
  A: "bg-a-bg text-a-fg border-[1.5px] border-a-solid",
  L: "bg-l-bg text-l-fg",
  H: "bg-h-bg text-h-fg",
  S: "bg-off-bg text-off-fg font-semibold",
  "-": "bg-white text-muted font-semibold border border-line",
};
const fromStatus = { present: "P", absent: "A", leave: "L" } as const;

export default function ParentAttendance() {
  const me = useMe();
  const { child } = useChild();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [month, setMonth] = useState(() => monthStart(me.today));
  const end = monthEnd(month);
  const thisMonth = monthStart(me.today);

  const { data, error, loading, reload } = useLoad(async () => {
    const [att, hol, summary] = await Promise.all([
      supabase.from("attendance").select("date, status").eq("student_id", child.id).gte("date", month).lte("date", end),
      supabase.from("holidays").select("date, name").gte("date", month).lte("date", end),
      month > me.today
        ? null
        : api<{ working_days: number; present: number; absent: number; on_leave: number; holidays: number; attendance_pct: string | null }>(
            `/students/${child.id}/attendance-summary?from_date=${month}&to_date=${end}`,
          ),
    ]);
    return {
      marked: new Map(must(att).map((r) => [r.date as string, fromStatus[r.status as keyof typeof fromStatus]])),
      holidays: new Map(must(hol).map((h) => [h.date as string, h.name as string])),
      summary,
    };
  }, [child.id, month]);

  const [y, m] = parts(month);
  const lead = isoDow(month) % 7; // Sunday-first grid
  const days = Array.from({ length: Number(end.slice(8)) }, (_, i) => {
    const day = iso(y, m, i + 1);
    const s: Day =
      data?.marked.get(day) ?? (data?.holidays.has(day) ? "H" : me.settings.weekly_offs.includes(isoDow(day)) ? "S" : "-");
    return { day, n: i + 1, s, future: day > me.today, title: data?.holidays.get(day) };
  });
  const holidaysThisMonth = data ? [...data.holidays.entries()] : [];
  const sum = data?.summary;

  return (
    <>
      <PageTitle title={t("nav.attendance")} sub={`${child.full_name} · ${t("common.class")} ${child.class_name}${child.section_name}`} />

      <div className="flex items-center justify-between rounded-[14px] border border-line bg-white p-1">
        <button type="button" aria-label={t("cal.prev")} onClick={() => setMonth(addMonths(month, -1))} className="flex h-10 w-11 items-center justify-center">
          <Icon name="back" size={18} stroke={2.5} />
        </button>
        <div className="text-[16px] font-extrabold">{fmt(month, i18n.language, { month: "long", year: "numeric" })}</div>
        <button
          type="button"
          aria-label={t("cal.next")}
          disabled={month >= thisMonth}
          onClick={() => setMonth(addMonths(month, 1))}
          className="flex h-10 w-11 items-center justify-center disabled:opacity-30"
        >
          <Icon name="next" size={18} stroke={2.5} />
        </button>
      </div>

      {error && <ErrorNote error={error} onRetry={reload} />}
      {loading && !data && <Loading />}

      {sum && (
        <section className="flex items-center gap-4 rounded-[18px] bg-brand p-4 text-white">
          <div className="flex min-w-24 flex-col gap-0.5">
            <div className="num text-[34px] font-extrabold leading-none tracking-tight">
              {sum.attendance_pct === null ? "–" : `${Number(sum.attendance_pct).toFixed(0)}%`}
            </div>
            <div className="text-[12px] text-brand-muted">{t("cal.ofWorking", { p: sum.present, n: sum.working_days })}</div>
          </div>
          <dl className="m-0 grid flex-1 grid-cols-2 gap-x-2.5 gap-y-1.5 text-[13px]">
            {(
              [
                ["cal.present", sum.present],
                ["cal.absent", sum.absent],
                ["cal.leave", sum.on_leave],
                ["cal.holidays", sum.holidays],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="flex justify-between">
                <dt className="text-brand-muted">{t(k)}</dt>
                <dd className="num m-0 font-extrabold">{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {data && (
        <div className="flex flex-col gap-2 rounded-[18px] border border-line bg-white px-3 py-3.5">
          <div className="grid grid-cols-7 gap-1.5 text-center text-[11.5px] font-bold text-muted">
            {[0, 1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i}>{fmt(iso(2026, 11, 1 + i), i18n.language, { weekday: "short" })}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: lead }, (_, i) => (
              <div key={`e${i}`} />
            ))}
            {days.map((d) => (
              <div
                key={d.day}
                title={d.title}
                aria-label={`${d.n}: ${t(`cal.state.${d.s}`)}${d.title ? `, ${d.title}` : ""}`}
                className={cx(
                  "num flex h-11 flex-col items-center justify-center rounded-[10px] text-[14px] font-extrabold",
                  d.future && d.s === "-" ? "text-blank" : dayLook[d.s],
                  d.day === me.today && "ring-2 ring-marigold",
                )}
              >
                {d.n}
                {"PALH".includes(d.s) && <span className="text-[9.5px] font-bold leading-none">{t(`cal.short.${d.s}`)}</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2 text-[12px] font-bold">
        {(["P", "A", "L", "H"] as const).map((s) => (
          <span key={s} className={cx("rounded-full px-2.5 py-1", dayLook[s].replace(/border\S*/g, ""))}>
            {t(`cal.short.${s}`)} {t(`cal.state.${s}`)}
          </span>
        ))}
      </div>

      {holidaysThisMonth.length > 0 && (
        <div className="text-[13px] text-muted">
          {holidaysThisMonth.map(([d, n]) => `${fmt(d, i18n.language, { day: "numeric", month: "short" })}: ${n}`).join(" · ")}
        </div>
      )}
      <p className="m-0 text-[12.5px] leading-relaxed text-muted">{t("cal.note")}</p>

      <Button size="lg" onClick={() => navigate("/parent/leave")} className="mt-1">
        <Icon name="plus" />
        {t("parent.applyLeave")}
      </Button>
    </>
  );
}
