import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMe } from "../../auth";
import { Button, Empty, ErrorNote, Icon, Loading, Note, Pill, Sheet, cx } from "../../components/ui";
import { api } from "../../lib/api";
import { fmt, isoDow } from "../../lib/dates";
import { roster } from "../../lib/roster";
import { must, supabase } from "../../lib/supabase";
import { useLoad } from "../../lib/useLoad";

interface Result {
  counts: { present: number; absent: number; leave: number };
  absent_alerts_queued: number;
}

/** Tick register (design: TeacherRegister). Ticked = present, blank = absent, approved leave is locked. */
export default function Register() {
  const me = useMe();
  const { t, i18n } = useTranslation();
  const section = me.class_teacher_of[0];
  const [picked, setPicked] = useState<Set<string> | null>(null); // null = as last submitted
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Result | null>(null);

  const { data, error: loadError, loading, reload } = useLoad(async () => {
    if (!section) return null;
    const [pupils, att, holiday] = await Promise.all([
      roster(section.id),
      supabase.from("attendance").select("student_id, status").eq("section_id", section.id).eq("date", me.today),
      supabase.from("holidays").select("name").eq("date", me.today).maybeSingle(),
    ]);
    const status = new Map(must(att).map((a) => [a.student_id as string, a.status as string]));
    return { pupils, status, holiday: must(holiday) };
  }, [section?.id, me.today]);

  // A re-opened register starts from what was submitted.
  const ticked = picked ?? new Set([...(data?.status ?? [])].filter(([, s]) => s === "present").map(([id]) => id));

  if (!section) return <Empty>{t("reg.notClassTeacher")}</Empty>;

  const closed = data?.holiday?.name ?? (me.settings.weekly_offs.includes(isoDow(me.today)) ? t("parent.weeklyOff") : null);
  const onLeave = (id: string) => data?.status.get(id) === "leave";
  const markable = data?.pupils.filter((p) => !onLeave(p.id)) ?? [];
  const blanks = markable.filter((p) => !ticked.has(p.id));
  const leaveCount = (data?.pupils.length ?? 0) - markable.length;
  const submittedBefore = (data?.status.size ?? 0) > 0;

  const toggle = (id: string) => {
    setSaved(null);
    const n = new Set(ticked);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setPicked(n);
  };

  async function submit() {
    setConfirming(false);
    setBusy(true);
    setError(null);
    try {
      const r = await api<Result>("/attendance/register", {
        body: { section_id: section.id, date: me.today, present_student_ids: [...ticked] },
      });
      setSaved(r);
      setPicked(null);
      reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="-mx-4 -mt-5 flex flex-col lg:mx-0 lg:mt-0 lg:overflow-hidden lg:rounded-[20px] lg:border lg:border-line">
      <header className="flex flex-col gap-3 bg-brand px-[18px] pb-[18px] pt-7 text-white lg:pt-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <div className="text-[13px] text-brand-muted">
              {fmt(me.today, i18n.language, { weekday: "short", day: "numeric", month: "short" })} · {t("role.classTeacher")}
            </div>
            <h1 className="m-0 text-[22px] font-extrabold">{t("reg.title", { cls: `${section.class_name}${section.section_name}` })}</h1>
          </div>
          {!closed && data && (
            <button
              type="button"
              onClick={() => {
                setSaved(null);
                setPicked(new Set(markable.map((p) => p.id)));
              }}
              className="h-10 shrink-0 rounded-xl border border-brand-line px-3 text-[13px] font-bold"
            >
              {t("reg.tickAll")}
            </button>
          )}
        </div>
        <p className="m-0 text-[13px] text-brand-soft">{t("reg.help")}</p>
        {data && !closed && (
          <div className="flex flex-wrap gap-2">
            <Pill tone="p">{t("reg.nPresent", { n: markable.length - blanks.length })}</Pill>
            <Pill tone="a">{t("reg.nBlank", { n: blanks.length })}</Pill>
            {leaveCount > 0 && <Pill tone="l">{t("reg.nLeave", { n: leaveCount })}</Pill>}
          </div>
        )}
      </header>

      <div className="flex flex-col bg-white px-3.5 py-2 lg:bg-paper">
        {loadError && <ErrorNote error={loadError} onRetry={reload} />}
        {loading && !data && <Loading />}
        {closed && <Note tone="h">{t("teacher.closed", { why: closed })}</Note>}
        {data && !closed && data.pupils.length === 0 && <Empty>{t("reg.empty")}</Empty>}
        {data &&
          !closed &&
          data.pupils.map((p) => (
            <div key={p.id} className="flex min-h-[52px] items-center gap-3 border-b border-line px-1 py-2">
              <div className="num w-7 text-[13px] font-bold text-muted">{p.roll}</div>
              <div className="flex-1 text-[16px] font-semibold">{p.name}</div>
              {onLeave(p.id) ? (
                <div className="flex items-center gap-1.5 text-[12px] font-bold text-l-fg">
                  {t("reg.approvedLeave")}
                  <div className="flex h-10 w-10 items-center justify-center rounded-[10px] border-2 border-marigold-dark bg-l-bg text-[15px] font-extrabold">
                    {t("cal.short.L")}
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => toggle(p.id)}
                  aria-pressed={ticked.has(p.id)}
                  aria-label={t(ticked.has(p.id) ? "reg.markedPresent" : "reg.markAbsent", { name: p.name })}
                  className={cx(
                    "flex h-11 w-11 items-center justify-center rounded-xl border-2 transition-colors",
                    ticked.has(p.id) ? "border-p-solid bg-p-solid text-white" : "border-blank bg-white",
                  )}
                >
                  {ticked.has(p.id) && <Icon name="check" size={22} stroke={3} />}
                </button>
              )}
            </div>
          ))}
      </div>

      {data && !closed && data.pupils.length > 0 && (
        <div className="sticky bottom-[72px] flex flex-col gap-2 border-t border-line bg-white px-[18px] pb-4 pt-3.5 lg:bottom-0">
          {saved && (
            <div className="flex items-center gap-2.5 rounded-[14px] bg-p-bg p-3.5 text-[14px] font-bold text-p-fg" role="status">
              <Icon name="check" stroke={3} />
              {t("reg.saved", { count: saved.absent_alerts_queued })}
            </div>
          )}
          {error && <ErrorNote error={error} />}
          {submittedBefore && !saved && <div className="text-[12.5px] text-muted">{t("reg.resubmit")}</div>}
          <Button size="lg" busy={busy} onClick={() => (blanks.length ? setConfirming(true) : submit())}>
            {t(submittedBefore ? "reg.update" : "reg.submit")}
          </Button>
        </div>
      )}

      {confirming && (
        <Sheet title={t("reg.confirmTitle", { count: blanks.length })} onClose={() => setConfirming(false)}>
          <p className="m-0 text-[15px] leading-relaxed text-muted">
            {t("reg.confirmBody", { names: blanks.map((p) => p.name).join(", ") })}
          </p>
          <div className="flex gap-2.5">
            <Button variant="outline" size="lg" className="flex-1" onClick={() => setConfirming(false)}>
              {t("reg.goBack")}
            </Button>
            <Button size="lg" className="flex-1" onClick={submit}>
              {t("reg.confirm")}
            </Button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
