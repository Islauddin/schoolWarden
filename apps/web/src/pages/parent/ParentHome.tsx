import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useMe } from "../../auth";
import { Bar, Card, ErrorNote, Icon, Loading, Note, Stat, cx } from "../../components/ui";
import { api } from "../../lib/api";
import { fmt, isoDow, monthStart, greetingKey } from "../../lib/dates";
import { MARK_SELECT, byExam, pct, weakest, type MarkRow, type Rank } from "../../lib/results";
import { must, supabase } from "../../lib/supabase";
import { useLoad } from "../../lib/useLoad";
import { ChildSwitcher, useChild } from "./ParentLayout";

interface Summary {
  working_days: number;
  present: number;
  absent: number;
  on_leave: number;
  holidays: number;
  attendance_pct: string | null;
}

export default function ParentHome() {
  const me = useMe();
  const { child } = useChild();
  const { t, i18n } = useTranslation();
  const first = child.full_name.split(" ")[0];

  const { data, error, loading, reload } = useLoad(async () => {
    const [today, holiday, summary, marks] = await Promise.all([
      supabase.from("attendance").select("status, updated_at").eq("student_id", child.id).eq("date", me.today).maybeSingle(),
      supabase.from("holidays").select("name").eq("date", me.today).maybeSingle(),
      api<Summary>(`/students/${child.id}/attendance-summary?from_date=${monthStart(me.today)}&to_date=${me.today}`),
      supabase.from("marks").select(MARK_SELECT).eq("student_id", child.id),
    ]);
    const exams = byExam(must(marks) as unknown as MarkRow[]);
    const latest = exams[0];
    const rank = latest
      ? await api<Rank>(`/students/${child.id}/rank?exam_id=${latest.examId}`).catch(() => null)
      : null;
    return { today: must(today), holiday: must(holiday), summary, latest, rank };
  }, [child.id]);

  const greeting = t(greetingKey(me.timezone), { name: me.full_name.split(" ")[0] });
  const offToday = me.settings.weekly_offs.includes(isoDow(me.today));

  return (
    <>
      <div className="flex items-center justify-between pt-1">
        <div className="flex flex-col gap-0.5">
          <div className="text-[13px] text-muted">{greeting}</div>
          <ChildSwitcher />
        </div>
      </div>

      {loading && !data && <Loading />}
      {error && <ErrorNote error={error} onRetry={reload} />}
      {data && (
        <>
          <TodayCard
            first={first}
            status={data.today?.status}
            markedAt={data.today?.updated_at}
            closed={data.holiday?.name ?? (offToday ? t("parent.weeklyOff") : null)}
            dateLabel={fmt(me.today, i18n.language, { weekday: "short", day: "numeric", month: "short" })}
          />

          <div className="grid grid-cols-3 gap-2.5">
            <Stat
              label={t("parent.attendance")}
              value={pct(data.summary.attendance_pct)}
              sub={fmt(me.today, i18n.language, { month: "long" })}
            />
            <RankStat rank={data.rank} />
            <Stat label={t("parent.average")} value={data.latest ? pct(data.latest.pct) : "–"} sub={data.latest?.name ?? t("parent.noResults")} />
          </div>

          {data.latest ? (
            <Card className="flex flex-col gap-3">
              <div className="flex items-baseline justify-between">
                <h2 className="m-0 text-[16px] font-extrabold">{t("parent.resultsOf", { exam: data.latest.name })}</h2>
                <Link to="/parent/marks" className="text-[13px] font-bold text-brand no-underline">
                  {t("common.seeAll")}
                </Link>
              </div>
              {data.latest.subjects.map((s) => {
                const low = data.latest!.pct - s.pct >= 5;
                return (
                  <div key={s.name} className="flex flex-col gap-1.5">
                    <div className="flex justify-between text-[14px]">
                      <span className="font-semibold">{s.name}</span>
                      <span className="num font-extrabold">{s.absent ? t("marks.absent") : `${s.score}/${s.max}`}</span>
                    </div>
                    <Bar pct={s.pct} tone={low ? "marigold" : "brand"} />
                  </div>
                );
              })}
              {(() => {
                const w = weakest(data.latest);
                return w && <Note>{t("parent.weakSubject", { subject: w.name, gap: w.gap, name: first })}</Note>;
              })()}
            </Card>
          ) : (
            <Card className="text-[14px] text-muted">{t("parent.noResultsYet")}</Card>
          )}

          <Link
            to="/parent/leave"
            className="flex items-center justify-between rounded-[18px] border border-line bg-white px-4 py-3.5 text-ink no-underline"
          >
            <div className="flex flex-col">
              <span className="text-[15px] font-extrabold">{t("parent.applyLeave")}</span>
              <span className="text-[13px] text-muted">{t("parent.applyLeaveHint")}</span>
            </div>
            <Icon name="next" className="text-muted" />
          </Link>
        </>
      )}
    </>
  );
}

function TodayCard({
  first,
  status,
  markedAt,
  closed,
  dateLabel,
}: {
  first: string;
  status?: "present" | "absent" | "leave";
  markedAt?: string;
  closed: string | null;
  dateLabel: string;
}) {
  const { t, i18n } = useTranslation();
  const state = status ?? (closed ? "closed" : "pending");
  const look = {
    present: { pill: "bg-p-bg text-p-fg", dot: "bg-p-solid", icon: "check" as const },
    absent: { pill: "bg-a-bg text-a-fg", dot: "bg-a-solid", icon: "bell" as const },
    leave: { pill: "bg-l-bg text-l-fg", dot: "bg-marigold-dark", icon: "calendar" as const },
    closed: { pill: "bg-h-bg text-h-fg", dot: "bg-h-fg", icon: "calendar" as const },
    pending: { pill: "bg-white/15 text-white", dot: "bg-white/20", icon: "register" as const },
  }[state];
  const time = markedAt
    ? new Intl.DateTimeFormat(i18n.language === "hi" ? "hi-IN" : "en-IN", { hour: "numeric", minute: "2-digit" }).format(new Date(markedAt))
    : null;

  return (
    <section className="flex flex-col gap-3 rounded-[20px] bg-brand p-[18px] text-white" aria-live="polite">
      <div className="flex items-center justify-between">
        <div className="text-[13px] font-semibold text-brand-muted">
          {t("parent.today")} · {dateLabel}
        </div>
        <span className={cx("rounded-full px-2.5 py-1 text-[12px] font-extrabold uppercase", look.pill)}>{t(`today.${state}.pill`)}</span>
      </div>
      <div className="flex items-center gap-3">
        <div className={cx("flex h-11 w-11 shrink-0 items-center justify-center rounded-full", look.dot)}>
          <Icon name={look.icon} size={22} stroke={3} />
        </div>
        <div className="flex flex-col gap-0.5">
          <div className="text-[18px] font-extrabold">{t(`today.${state}.title`, { name: first })}</div>
          <div className="text-[13px] text-brand-muted">
            {state === "closed" ? closed : time ? t("today.markedAt", { time }) : t(`today.${state}.sub`)}
          </div>
        </div>
      </div>
    </section>
  );
}

function RankStat({ rank }: { rank: Rank | null }) {
  const { t } = useTranslation();
  if (!rank || rank.display === "off") return <Stat label={t("parent.classRank")} value="–" sub={t("parent.rankOff")} />;
  if (rank.display === "percentile") return <Stat label={t("parent.classRank")} value={t(`parent.band.${rank.band}`)} sub={t("parent.ofClass", { n: rank.out_of })} />;
  return (
    <Stat
      label={t("parent.classRank")}
      value={
        <>
          {rank.rank}
          <span className="text-[14px] font-bold text-muted"> / {rank.out_of}</span>
        </>
      }
      sub={t(`parent.band.${rank.band}`)}
    />
  );
}
