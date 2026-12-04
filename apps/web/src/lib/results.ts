// Published marks, grouped by exam: shared by the parent home and marks screens.

export interface MarkRow {
  score: number | null;
  is_absent: boolean;
  assessments: {
    max_marks: number;
    exam_id: string;
    exams: { name: string; starts_on: string | null } | null;
    subjects: { name: string } | null;
  };
}

export interface ExamResult {
  examId: string;
  name: string;
  startsOn: string | null;
  pct: number; // over all published subjects, absent counts as 0
  subjects: { name: string; score: number | null; max: number; absent: boolean; pct: number }[];
}

export const MARK_SELECT =
  "score, is_absent, assessments!inner(max_marks, exam_id, exams(name, starts_on), subjects(name))";

export function byExam(rows: MarkRow[]): ExamResult[] {
  const exams = new Map<string, ExamResult & { got: number; out: number }>();
  for (const r of rows) {
    const a = r.assessments;
    const e =
      exams.get(a.exam_id) ??
      { examId: a.exam_id, name: a.exams?.name ?? "", startsOn: a.exams?.starts_on ?? null, pct: 0, subjects: [], got: 0, out: 0 };
    const max = Number(a.max_marks);
    const score = r.score === null ? null : Number(r.score);
    e.subjects.push({ name: a.subjects?.name ?? "", score, max, absent: r.is_absent, pct: ((score ?? 0) / max) * 100 });
    e.got += score ?? 0;
    e.out += max;
    exams.set(a.exam_id, e);
  }
  return [...exams.values()]
    .map(({ got, out, ...e }) => ({ ...e, pct: (got / out) * 100, subjects: e.subjects.sort((x, y) => x.name.localeCompare(y.name)) }))
    .sort((x, y) => (y.startsOn ?? "").localeCompare(x.startsOn ?? ""));
}

/** The subject furthest below the child's own average in this exam, if it is at least 5 points below. */
export function weakest(e: ExamResult) {
  const low = [...e.subjects].sort((x, y) => x.pct - y.pct)[0];
  return low && e.subjects.length > 1 && e.pct - low.pct >= 5 ? { name: low.name, gap: Math.round(e.pct - low.pct) } : null;
}

export interface Rank {
  display: "exact" | "percentile" | "off";
  rank: number | null;
  out_of: number | null;
  percent: string | null;
  band: string | null;
}

export const pct = (n: number | string | null | undefined, digits = 0) =>
  n === null || n === undefined ? "–" : `${Number(n).toFixed(digits)}%`;
