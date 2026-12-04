import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useMe } from "../../auth";
import { Card, ErrorNote, Icon, Loading, Pill } from "../../components/ui";
import { fmt, isoDow } from "../../lib/dates";
import { must, supabase } from "../../lib/supabase";
import { useLoad } from "../../lib/useLoad";
import { MarksList } from "./MarksList";

export default function TeacherHome() {
  const me = useMe();
  const { t, i18n } = useTranslation();
  const sections = me.class_teacher_of.map((s) => s.id);

  const { data, error, loading, reload } = useLoad(async () => {
    if (!sections.length) return null;
    const [att, holiday, leave] = await Promise.all([
      supabase.from("attendance").select("section_id, status").in("section_id", sections).eq("date", me.today),
      supabase.from("holidays").select("name").eq("date", me.today).maybeSingle(),
      supabase.from("leave_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    ]);
    return { att: must(att), holiday: must(holiday), pendingLeave: leave.count ?? 0 };
  }, [me.today]);

  const closed = data?.holiday?.name ?? (me.settings.weekly_offs.includes(isoDow(me.today)) ? t("parent.weeklyOff") : null);

  return (
    <>
      <div className="flex flex-col gap-0.5 pt-1">
        <div className="text-[13px] text-muted">{fmt(me.today, i18n.language, { weekday: "long", day: "numeric", month: "long" })}</div>
        <h1 className="m-0 text-[22px] font-extrabold">{t("teacher.hello", { name: me.full_name.split(" ")[0] })}</h1>
      </div>

      {error && <ErrorNote error={error} onRetry={reload} />}
      {loading && sections.length > 0 && !data && <Loading />}

      {data &&
        me.class_teacher_of.map((s) => {
          const rows = data.att.filter((a) => a.section_id === s.id);
          const n = (st: string) => rows.filter((a) => a.status === st).length;
          return (
            <Link key={s.id} to="/teacher/register" className="no-underline">
              <section className="flex items-center gap-3 rounded-[20px] bg-brand p-[18px] text-white">
                <div className="flex flex-1 flex-col gap-1">
                  <div className="text-[13px] text-brand-muted">{t("teacher.registerOf", { cls: `${s.class_name}${s.section_name}` })}</div>
                  <div className="text-[18px] font-extrabold">
                    {closed ? t("teacher.closed", { why: closed }) : rows.length ? t("teacher.registerDone") : t("teacher.registerPending")}
                  </div>
                  {rows.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <Pill tone="p">{t("reg.nPresent", { n: n("present") })}</Pill>
                      <Pill tone="a">{t("reg.nAbsent", { n: n("absent") })}</Pill>
                      {n("leave") > 0 && <Pill tone="l">{t("reg.nLeave", { n: n("leave") })}</Pill>}
                    </div>
                  )}
                </div>
                {!closed && <Icon name="next" />}
              </section>
            </Link>
          );
        })}

      {data && data.pendingLeave > 0 && (
        <Link to="/teacher/leave" className="no-underline">
          <Card className="flex items-center justify-between text-ink">
            <div className="flex flex-col">
              <span className="text-[15px] font-extrabold">{t("teacher.pendingLeave", { count: data.pendingLeave })}</span>
              <span className="text-[13px] text-muted">{t("teacher.pendingLeaveHint")}</span>
            </div>
            <Icon name="next" className="text-muted" />
          </Card>
        </Link>
      )}

      <h2 className="m-0 mt-2 text-[16px] font-extrabold">{t("teacher.myMarks")}</h2>
      <MarksList />
    </>
  );
}
