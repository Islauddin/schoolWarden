import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Card, Empty, ErrorNote, Loading, cx } from "../../components/ui";
import { currentSections, mean } from "../../lib/school";
import { must, supabase } from "../../lib/supabase";
import { useLoad } from "../../lib/useLoad";

interface Row {
  student_id: string;
  score: number | null;
  assessments: { max_marks: number; section_id: string; subjects: { name: string } | null };
}

// CBSE 9-point bands (A1 = 91–100 … E = below 33).
const BANDS: [string, number][] = [
  ["A1", 91],
  ["A2", 81],
  ["B1", 71],
  ["B2", 61],
  ["C1", 51],
  ["C2", 41],
  ["D", 33],
  ["E", 0],
];
const band = (p: number) => BANDS.find(([, min]) => p >= min)![0];
const heat = (v: number) =>
  v >= 80 ? "bg-brand text-white" : v >= 70 ? "bg-brand-soft text-brand-dark" : v >= 60 ? "bg-l-bg text-l-fg" : "bg-a-bg text-a-fg";
const f1 = (n: number) => (isNaN(n) ? "–" : `${n.toFixed(1)}%`);

/** School-wide and class-wise performance over published marks (design: Performance). */
export default function Performance() {
  const { t } = useTranslation();
  const [examId, setExamId] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);

  const exams = useLoad(
    async () => must(await supabase.from("exams").select("id, name, starts_on").order("starts_on", { ascending: false, nullsFirst: false })),
    [],
  );
  const exam = exams.data?.find((e) => e.id === examId) ?? exams.data?.[0];

  const { data, error, loading, reload } = useLoad(async () => {
    if (!exam) return null;
    const [sections, marks] = await Promise.all([
      currentSections(),
      supabase
        .from("marks")
        .select("student_id, score, assessments!inner(max_marks, section_id, exam_id, status, subjects(name))")
        .eq("assessments.exam_id", exam.id)
        .eq("assessments.status", "published"),
    ]);
    const rows = must(marks) as unknown as Row[];
    const ids = [...new Set(rows.map((r) => r.student_id))];
    const names = ids.length
      ? new Map(must(await supabase.from("students").select("id, full_name").in("id", ids)).map((s) => [s.id, s.full_name as string]))
      : new Map<string, string>();
    return { sections, rows, names };
  }, [exam?.id]);

  // ---- derive everything from the published marks
  const rows = data?.rows ?? [];
  const pctOf = (r: Row) => (100 * Number(r.score ?? 0)) / Number(r.assessments.max_marks);
  const subjects = [...new Set(rows.map((r) => r.assessments.subjects?.name ?? ""))].sort();
  const students = new Map<string, { section: string; got: number; out: number }>();
  for (const r of rows) {
    const s = students.get(r.student_id) ?? { section: r.assessments.section_id, got: 0, out: 0 };
    s.got += Number(r.score ?? 0);
    s.out += Number(r.assessments.max_marks);
    students.set(r.student_id, s);
  }
  const studentPct = [...students].map(([id, s]) => ({ id, section: s.section, pct: (100 * s.got) / s.out }));
  const schoolAvg = mean(studentPct.map((s) => s.pct));
  const subjectAvg = (sub: string, section?: string) =>
    mean(rows.filter((r) => r.assessments.subjects?.name === sub && (!section || r.assessments.section_id === section)).map(pctOf));
  const classes = (data?.sections ?? [])
    .map((s) => ({ ...s, avg: mean(studentPct.filter((x) => x.section === s.id).map((x) => x.pct)) }))
    .filter((c) => !isNaN(c.avg));
  const ranked = [...classes].sort((a, b) => b.avg - a.avg);
  const sel = classes.find((c) => c.id === picked) ?? ranked[0];
  const grades = BANDS.map(([g]) => ({ g, n: studentPct.filter((s) => band(s.pct) === g).length }));
  const maxGrade = Math.max(1, ...grades.map((g) => g.n));
  const inSel = studentPct.filter((s) => s.section === sel?.id).sort((a, b) => b.pct - a.pct);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h1 className="m-0 text-[26px] font-extrabold">{t("perf.title")}</h1>
          <div className="text-[14px] text-muted">{t("perf.sub", { exam: exam?.name ?? "", n: studentPct.length })}</div>
        </div>
        {exams.data && exams.data.length > 1 && (
          <div className="flex flex-wrap gap-1.5 rounded-xl border border-line bg-white p-1" role="tablist">
            {exams.data.map((e) => (
              <button
                key={e.id}
                type="button"
                role="tab"
                aria-selected={e.id === exam?.id}
                onClick={() => setExamId(e.id)}
                className={cx("h-9 rounded-lg px-3.5 text-[13px] font-bold", e.id === exam?.id ? "bg-brand text-white" : "text-ink")}
              >
                {e.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {(exams.error || error) && <ErrorNote error={(exams.error ?? error)!} onRetry={reload} />}
      {(exams.loading || loading) && !data && <Loading />}
      {exams.data?.length === 0 && <Empty>{t("teacher.noExams")}</Empty>}
      {data && rows.length === 0 && <Empty>{t("perf.nothingPublished")}</Empty>}

      {data && rows.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            <Tile label={t("perf.schoolAvg")} value={f1(schoolAvg)} sub={t("perf.studentsCounted", { n: studentPct.length })} />
            <Tile
              label={t("perf.passRate")}
              value={f1((100 * studentPct.filter((s) => s.pct >= 33).length) / studentPct.length)}
              sub={t("perf.ofStudents", { n: studentPct.filter((s) => s.pct >= 33).length, total: studentPct.length })}
            />
            <Tile label={t("perf.ninety")} value={studentPct.filter((s) => s.pct >= 90).length} sub={ranked[0] && t("perf.topClass", { cls: ranked[0].label, avg: f1(ranked[0].avg) })} />
            <Tile label={t("perf.support")} value={studentPct.filter((s) => s.pct < 33).length} sub={t("perf.supportHint")} tone="a" />
          </div>

          <div className="grid gap-3.5 xl:grid-cols-[3fr_2fr]">
            <Card as="section" className="flex flex-col gap-3.5 overflow-x-auto p-5">
              <div className="flex flex-col gap-0.5">
                <h2 className="m-0 text-[17px] font-extrabold">{t("perf.heatTitle")}</h2>
                <div className="text-[13px] text-muted">{t("perf.heatHint")}</div>
              </div>
              <table className="w-full border-separate border-spacing-1 text-center text-[14px]">
                <thead>
                  <tr className="text-[12px] font-bold text-muted">
                    <th className="text-left">{t("common.class")}</th>
                    {subjects.map((s) => (
                      <th key={s}>{s}</th>
                    ))}
                    <th>{t("perf.average")}</th>
                  </tr>
                </thead>
                <tbody>
                  {classes.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => setPicked(c.id)}
                      className={cx("cursor-pointer", c.id === sel?.id && "outline-2 outline-marigold")}
                      aria-selected={c.id === sel?.id}
                    >
                      <th className="text-left font-extrabold">
                        <button type="button" className="font-extrabold" onClick={() => setPicked(c.id)}>
                          {c.label}
                        </button>
                      </th>
                      {subjects.map((s) => {
                        const v = subjectAvg(s, c.id);
                        return (
                          <td key={s} className={cx("num h-10 rounded-lg font-bold", isNaN(v) ? "bg-track text-muted" : heat(v))}>
                            {isNaN(v) ? "–" : Math.round(v)}
                          </td>
                        );
                      })}
                      <td className="num font-extrabold">{f1(c.avg)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex flex-wrap gap-3 text-[12px] font-bold text-muted">
                {[
                  ["bg-brand", "80%+"],
                  ["bg-brand-soft", "70–79%"],
                  ["bg-l-bg", "60–69%"],
                  ["bg-a-bg", t("perf.below60")],
                ].map(([c, l]) => (
                  <span key={l} className="flex items-center gap-1.5">
                    <span className={cx("h-3 w-3 rounded", c)} />
                    {l}
                  </span>
                ))}
              </div>
            </Card>

            <Card as="section" className="flex flex-col gap-3 p-5">
              <h2 className="m-0 text-[17px] font-extrabold">{t("perf.spread")}</h2>
              <div className="flex h-40 items-end gap-2">
                {grades.map((g) => (
                  <div key={g.g} className="flex flex-1 flex-col items-center justify-end gap-1">
                    <div className="num text-[12px] font-bold">{g.n}</div>
                    <div
                      className={cx("w-full rounded-t-md", g.g === "E" ? "bg-a-solid" : g.g === "D" ? "bg-marigold" : "bg-brand")}
                      style={{ height: `${(g.n / maxGrade) * 120}px`, minHeight: g.n ? 4 : 0 }}
                    />
                  </div>
                ))}
              </div>
              <div className="flex gap-2 text-center text-[12px] font-bold text-muted">
                {grades.map((g) => (
                  <div key={g.g} className="flex-1">
                    {g.g}
                  </div>
                ))}
              </div>
              <p className="m-0 text-[12.5px] leading-relaxed text-muted">{t("perf.bandsNote")}</p>
            </Card>
          </div>

          {sel && (
            <Card as="section" className="flex flex-col gap-4 p-5">
              <h2 className="m-0 text-[17px] font-extrabold">
                {t("perf.classLine", { cls: sel.label, avg: f1(sel.avg), rank: ranked.indexOf(sel) + 1, total: ranked.length })}
              </h2>
              <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
                <div className="flex flex-col gap-3">
                  <div className="text-[13px] font-bold text-muted">{t("perf.vsSchool")}</div>
                  {subjects.map((s) => {
                    const v = subjectAvg(s, sel.id);
                    const sc = subjectAvg(s);
                    if (isNaN(v)) return null;
                    return (
                      <div key={s} className="flex flex-col gap-1.5">
                        <div className="flex justify-between text-[14px]">
                          <span className="font-semibold">{s}</span>
                          <span className="num font-extrabold">
                            {f1(v)} <span className="font-semibold text-muted">/ {t("perf.school")} {f1(sc)}</span>
                          </span>
                        </div>
                        <div className="relative h-2 rounded-full bg-track">
                          <div className={cx("h-2 rounded-full", v >= sc ? "bg-brand" : "bg-marigold")} style={{ width: `${v}%` }} />
                          <div className="absolute -top-1 h-4 w-0.5 bg-ink" style={{ left: `${sc}%` }} title={t("perf.school")} />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <StudentList title={t("perf.top")} list={inSel.slice(0, 3)} names={data.names} />
                  <StudentList title={t("perf.needHelp")} list={inSel.slice(3).reverse().slice(0, 3)} names={data.names} low />
                </div>
              </div>
            </Card>
          )}
        </>
      )}
    </>
  );
}

function Tile({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "a" }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-2xl border border-line bg-white p-[18px]">
      <div className="text-[13px] font-semibold text-muted">{label}</div>
      <div className={cx("num text-[30px] font-extrabold leading-tight", tone === "a" && "text-a-fg")}>{value}</div>
      {sub && <div className="text-[13px] text-muted">{sub}</div>}
    </div>
  );
}

function StudentList({ title, list, names, low }: { title: string; list: { id: string; pct: number }[]; names: Map<string, string>; low?: boolean }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="text-[13px] font-bold text-muted">{title}</div>
      {list.map((s) => (
        <div key={s.id} className="flex justify-between gap-2 text-[14px]">
          <span className="truncate font-semibold">{names.get(s.id)}</span>
          <span className={cx("num font-extrabold", low && s.pct < 33 && "text-a-fg")}>{Math.round(s.pct)}%</span>
        </div>
      ))}
    </div>
  );
}
