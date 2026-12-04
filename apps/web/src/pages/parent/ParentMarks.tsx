import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Bar, Card, Empty, ErrorNote, Loading, Note, PageTitle, cx } from "../../components/ui";
import { api } from "../../lib/api";
import { MARK_SELECT, byExam, pct, weakest, type MarkRow, type Rank } from "../../lib/results";
import { must, supabase } from "../../lib/supabase";
import { useLoad } from "../../lib/useLoad";
import { useChild } from "./ParentLayout";

export default function ParentMarks() {
  const { child } = useChild();
  const { t } = useTranslation();
  const first = child.full_name.split(" ")[0];
  const [examId, setExamId] = useState<string | null>(null);

  const exams = useLoad(
    async () => byExam(must(await supabase.from("marks").select(MARK_SELECT).eq("student_id", child.id)) as unknown as MarkRow[]),
    [child.id],
  );
  const exam = exams.data?.find((e) => e.examId === examId) ?? exams.data?.[0];
  const rank = useLoad(
    async () => (exam ? await api<Rank>(`/students/${child.id}/rank?exam_id=${exam.examId}`).catch(() => null) : null),
    [child.id, exam?.examId],
  );

  return (
    <>
      <PageTitle title={t("nav.marks")} sub={child.full_name} />
      {exams.loading && !exams.data && <Loading />}
      {exams.error && <ErrorNote error={exams.error} onRetry={exams.reload} />}
      {exams.data?.length === 0 && <Empty>{t("parent.noResultsYet")}</Empty>}

      {exams.data && exams.data.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1" role="tablist">
          {exams.data.map((e) => (
            <button
              key={e.examId}
              type="button"
              role="tab"
              aria-selected={e.examId === exam?.examId}
              onClick={() => setExamId(e.examId)}
              className={cx(
                "h-10 shrink-0 rounded-full px-4 text-[14px] font-bold",
                e.examId === exam?.examId ? "bg-brand text-white" : "border border-line bg-white text-ink",
              )}
            >
              {e.name}
            </button>
          ))}
        </div>
      )}

      {exam && (
        <>
          <section className="flex items-center justify-between rounded-[18px] bg-brand p-4 text-white">
            <div className="flex flex-col">
              <div className="text-[13px] text-brand-muted">{exam.name}</div>
              <div className="num text-[34px] font-extrabold leading-none">{pct(exam.pct, 1)}</div>
            </div>
            {rank.data && rank.data.display !== "off" && (
              <div className="flex flex-col items-end">
                <div className="text-[13px] text-brand-muted">{t("parent.classRank")}</div>
                <div className="num text-[24px] font-extrabold">
                  {rank.data.display === "exact" ? `${rank.data.rank} / ${rank.data.out_of}` : t(`parent.band.${rank.data.band}`)}
                </div>
              </div>
            )}
          </section>

          <Card className="flex flex-col gap-3.5">
            {exam.subjects.map((s) => (
              <div key={s.name} className="flex flex-col gap-1.5">
                <div className="flex justify-between text-[15px]">
                  <span className="font-semibold">{s.name}</span>
                  <span className="num font-extrabold">
                    {s.absent ? t("marks.absent") : `${s.score}/${s.max}`}
                    <span className="ml-2 text-[13px] font-bold text-muted">{s.absent ? "" : pct(s.pct)}</span>
                  </span>
                </div>
                <Bar pct={s.pct} tone={s.pct < 33 ? "a" : exam.pct - s.pct >= 5 ? "marigold" : "brand"} />
              </div>
            ))}
          </Card>
          {(() => {
            const w = weakest(exam);
            return w && <Note>{t("parent.weakSubject", { subject: w.name, gap: w.gap, name: first })}</Note>;
          })()}
          <p className="m-0 text-[12.5px] text-muted">{t("marks.publishedOnly")}</p>
        </>
      )}
    </>
  );
}
