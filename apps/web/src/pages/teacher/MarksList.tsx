import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useMe } from "../../auth";
import { Card, Empty, ErrorNote, Icon, Loading, PageTitle, Pill } from "../../components/ui";
import { must, supabase } from "../../lib/supabase";
import { useLoad } from "../../lib/useLoad";

/** Every exam × (section, subject) this teacher teaches, with its marks status. */
export function MarksList() {
  const me = useMe();
  const { t } = useTranslation();
  const { data, error, loading, reload } = useLoad(async () => {
    const [exams, assessments] = await Promise.all([
      supabase.from("exams").select("id, name, starts_on").order("starts_on", { ascending: false, nullsFirst: false }),
      supabase.from("assessments").select("exam_id, section_id, subject_id, status"),
    ]);
    return { exams: must(exams), assessments: must(assessments) };
  }, []);

  if (!me.teaches.length) return <Empty>{t("teacher.noSubjects")}</Empty>;
  if (error) return <ErrorNote error={error} onRetry={reload} />;
  if (loading && !data) return <Loading />;
  if (!data?.exams.length) return <Empty>{t("teacher.noExams")}</Empty>;

  return (
    <>
      {data.exams.map((x) => (
        <Card key={x.id} as="section" className="flex flex-col gap-1 p-2">
          <h3 className="m-0 px-2 pt-1.5 text-[15px] font-extrabold">{x.name}</h3>
          {me.teaches.map((tc) => {
            const a = data.assessments.find(
              (a) => a.exam_id === x.id && a.section_id === tc.section_id && a.subject_id === tc.subject_id,
            );
            const status = a?.status ?? "none";
            return (
              <Link
                key={tc.section_id + tc.subject_id}
                to={`/teacher/marks/${x.id}/${tc.section_id}/${tc.subject_id}`}
                className="flex min-h-12 items-center gap-3 rounded-xl px-2 text-ink no-underline hover:bg-paper"
              >
                <span className="flex-1 text-[15px] font-semibold">
                  {tc.class_name}
                  {tc.section_name} · {tc.subject_name}
                </span>
                <Pill tone={status === "published" ? "p" : status === "draft" ? "l" : "muted"}>{t(`marks.status.${status}`)}</Pill>
                <Icon name="next" size={18} className="text-muted" />
              </Link>
            );
          })}
        </Card>
      ))}
    </>
  );
}

export default function MarksHome() {
  const { t } = useTranslation();
  return (
    <>
      <PageTitle title={t("nav.marks")} sub={t("teacher.marksHint")} />
      <MarksList />
    </>
  );
}
