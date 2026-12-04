import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router";
import { useMe } from "../../auth";
import { Button, Card, Empty, ErrorNote, Field, Icon, Loading, Note, PageTitle, Pill, Sheet, cx, inputCls } from "../../components/ui";
import { api } from "../../lib/api";
import { roster } from "../../lib/roster";
import { must, supabase } from "../../lib/supabase";
import { useLoad } from "../../lib/useLoad";

interface Entry {
  score: string; // as typed
  absent: boolean;
}
interface Mark {
  id: string;
  student_id: string;
  score: number | null;
  is_absent: boolean;
}

/** Marks entry for one exam × section × subject: draft → save → publish (locks), then edit requests only. */
export default function MarksEntry() {
  const { examId = "", sectionId = "", subjectId = "" } = useParams();
  const me = useMe();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const teach = me.teaches.find((x) => x.section_id === sectionId && x.subject_id === subjectId);
  const [edits, setEdits] = useState<Record<string, Entry>>({});
  const [maxMarks, setMaxMarks] = useState("100");
  const [busy, setBusy] = useState<"" | "start" | "save" | "publish">("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [changeFor, setChangeFor] = useState<Mark | null>(null);

  const { data, error: loadError, loading, reload } = useLoad(async () => {
    const [exam, assessment, pupils] = await Promise.all([
      supabase.from("exams").select("name").eq("id", examId).single(),
      supabase
        .from("assessments")
        .select("id, max_marks, status")
        .eq("exam_id", examId)
        .eq("section_id", sectionId)
        .eq("subject_id", subjectId)
        .maybeSingle(),
      roster(sectionId),
    ]);
    const a = must(assessment);
    const [marks, requests] = a
      ? await Promise.all([
          supabase.from("marks").select("id, student_id, score, is_absent").eq("assessment_id", a.id),
          supabase.from("mark_edit_requests").select("mark_id, new_score, new_is_absent, status, marks!inner(assessment_id)").eq("marks.assessment_id", a.id),
        ])
      : [null, null];
    return {
      exam: must(exam).name as string,
      assessment: a as { id: string; max_marks: number; status: "draft" | "published" } | null,
      pupils,
      marks: new Map((marks ? (must(marks) as Mark[]) : []).map((m) => [m.student_id, m])),
      requests: requests ? must(requests) : [],
    };
  }, [examId, sectionId, subjectId]);

  if (!teach) return <Empty>{t("marks.notYours")}</Empty>;
  const title = `${teach.subject_name} · ${teach.class_name}${teach.section_name}`;
  const back = () => navigate(-1);

  if (loadError) return <ErrorNote error={loadError} onRetry={reload} />;
  if (loading && !data) return <Loading />;
  if (!data) return null;

  const a = data.assessment;
  const max = Number(a?.max_marks ?? 0);
  const entry = (id: string): Entry => {
    if (edits[id]) return edits[id];
    const m = data.marks.get(id);
    return { score: m?.score === null || m?.score === undefined ? "" : String(Number(m.score)), absent: m?.is_absent ?? false };
  };
  const invalid = (e: Entry) => !e.absent && e.score !== "" && (isNaN(Number(e.score)) || Number(e.score) < 0 || Number(e.score) > max);
  const filled = data.pupils.filter((p) => {
    const e = entry(p.id);
    return e.absent || (e.score !== "" && !invalid(e));
  });
  const anyInvalid = data.pupils.some((p) => invalid(entry(p.id)));
  const dirty = Object.keys(edits).length > 0;

  async function start() {
    setBusy("start");
    setError(null);
    try {
      await api("/assessments", { body: { exam_id: examId, section_id: sectionId, subject_id: subjectId, max_marks: Number(maxMarks) } });
      reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function save(): Promise<boolean> {
    const rows = Object.entries(edits)
      .map(([student_id, e]) => ({ student_id, ...e }))
      .filter((e) => e.absent || e.score !== "");
    if (!rows.length) return true;
    await api(`/assessments/${a!.id}/marks`, {
      method: "PUT",
      body: { marks: rows.map((r) => ({ student_id: r.student_id, is_absent: r.absent, score: r.absent ? null : Number(r.score) })) },
    });
    setEdits({});
    return true;
  }

  async function run(kind: "save" | "publish") {
    setConfirmPublish(false);
    setBusy(kind);
    setError(null);
    setNotice(null);
    try {
      await save();
      if (kind === "publish") {
        const r = await api<{ parent_alerts_queued: number }>(`/assessments/${a!.id}/publish`, { method: "POST" });
        setNotice(t("marks.published", { count: r.parent_alerts_queued }));
      } else setNotice(t("marks.saved"));
      reload();
    } catch (e) {
      setError((e as Error).message);
      reload();
    } finally {
      setBusy("");
    }
  }

  const set = (id: string, patch: Partial<Entry>) => {
    setNotice(null);
    setEdits((s) => ({ ...s, [id]: { ...entry(id), ...patch } }));
  };

  return (
    <>
      <PageTitle
        title={title}
        sub={data.exam}
        back={back}
        right={a && <Pill tone={a.status === "published" ? "p" : "l"}>{t(`marks.status.${a.status}`)}</Pill>}
      />

      {!a && (
        <Card as="section" className="flex flex-col gap-4">
          <p className="m-0 text-[15px] leading-relaxed text-muted">{t("marks.startHelp", { exam: data.exam })}</p>
          <Field label={t("marks.maxMarks")} htmlFor="max">
            <input id="max" type="number" inputMode="decimal" min={1} className={inputCls} value={maxMarks} onChange={(e) => setMaxMarks(e.target.value)} />
          </Field>
          {error && <ErrorNote error={error} />}
          <Button size="lg" busy={busy === "start"} disabled={!(Number(maxMarks) > 0)} onClick={start}>
            {t("marks.start")}
          </Button>
        </Card>
      )}

      {a && (
        <>
          <div className="flex items-center justify-between text-[14px] text-muted">
            <span>{t("marks.outOf", { max })}</span>
            <span className="num font-bold">{t("marks.entered", { n: filled.length, total: data.pupils.length })}</span>
          </div>
          {a.status === "published" && <Note tone="h">{t("marks.lockedHelp")}</Note>}

          <div className="overflow-hidden rounded-[18px] border border-line bg-white">
            {data.pupils.map((p) => {
              const e = entry(p.id);
              const mark = data.marks.get(p.id);
              const req = mark && data.requests.find((r) => r.mark_id === mark.id && r.status === "pending");
              return (
                <div key={p.id} className="flex min-h-14 items-center gap-3 border-b border-line px-3.5 py-2 last:border-b-0">
                  <div className="num w-6 text-[13px] font-bold text-muted">{p.roll}</div>
                  <div className="min-w-0 flex-1 truncate text-[15px] font-semibold">{p.name}</div>
                  {a.status === "draft" ? (
                    <>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.5"
                        min={0}
                        max={max}
                        aria-label={t("marks.scoreFor", { name: p.name })}
                        disabled={e.absent}
                        value={e.absent ? "" : e.score}
                        placeholder="–"
                        onChange={(ev) => set(p.id, { score: ev.target.value })}
                        className={cx(
                          "num h-11 w-20 rounded-xl border-[1.5px] bg-white text-center text-[17px] font-extrabold outline-none focus:border-brand disabled:bg-track",
                          invalid(e) ? "border-a-solid text-a-fg" : "border-line",
                        )}
                      />
                      <button
                        type="button"
                        aria-pressed={e.absent}
                        onClick={() => set(p.id, { absent: !e.absent })}
                        className={cx(
                          "h-11 w-12 rounded-xl border-[1.5px] text-[13px] font-extrabold",
                          e.absent ? "border-a-solid bg-a-bg text-a-fg" : "border-line text-muted",
                        )}
                      >
                        {t("marks.ab")}
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="num text-[16px] font-extrabold">{mark?.is_absent ? t("marks.absent") : `${Number(mark?.score)}`}</span>
                      {req ? (
                        <Pill tone="l">{t("marks.changeAsked", { v: req.new_is_absent ? t("marks.ab") : Number(req.new_score) })}</Pill>
                      ) : (
                        mark && (
                          <Button size="sm" variant="ghost" onClick={() => setChangeFor(mark)}>
                            {t("marks.requestChange")}
                          </Button>
                        )
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {notice && <Note tone="p">{notice}</Note>}
          {error && <ErrorNote error={error} />}
          {anyInvalid && <ErrorNote error={t("marks.overMax", { max })} />}

          {a.status === "draft" && (
            <div className="sticky bottom-[72px] flex gap-2.5 bg-paper py-2 lg:bottom-0">
              <Button variant="outline" size="lg" className="flex-1" busy={busy === "save"} disabled={!dirty || anyInvalid} onClick={() => run("save")}>
                {t("marks.saveDraft")}
              </Button>
              <Button
                size="lg"
                className="flex-1"
                busy={busy === "publish"}
                disabled={anyInvalid || filled.length < data.pupils.length}
                onClick={() => setConfirmPublish(true)}
              >
                {t("marks.publish")}
              </Button>
            </div>
          )}
          {a.status === "draft" && filled.length < data.pupils.length && (
            <div className="text-[12.5px] text-muted">{t("marks.publishNeedsAll")}</div>
          )}
        </>
      )}

      {confirmPublish && (
        <Sheet title={t("marks.confirmTitle")} onClose={() => setConfirmPublish(false)}>
          <p className="m-0 text-[15px] leading-relaxed text-muted">{t("marks.confirmBody", { title })}</p>
          <div className="flex gap-2.5">
            <Button variant="outline" size="lg" className="flex-1" onClick={() => setConfirmPublish(false)}>
              {t("reg.goBack")}
            </Button>
            <Button size="lg" className="flex-1" onClick={() => run("publish")}>
              <Icon name="lock" size={18} />
              {t("marks.publish")}
            </Button>
          </div>
        </Sheet>
      )}

      {changeFor && (
        <ChangeRequest
          mark={changeFor}
          max={max}
          name={data.pupils.find((p) => p.id === changeFor.student_id)?.name ?? ""}
          onClose={() => setChangeFor(null)}
          onSent={() => {
            setChangeFor(null);
            setNotice(t("marks.changeSent"));
            reload();
          }}
        />
      )}
    </>
  );
}

function ChangeRequest({ mark, max, name, onClose, onSent }: { mark: Mark; max: number; name: string; onClose: () => void; onSent: () => void }) {
  const { t } = useTranslation();
  const [score, setScore] = useState(mark.score === null ? "" : String(Number(mark.score)));
  const [absent, setAbsent] = useState(mark.is_absent);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bad = !absent && (score === "" || Number(score) < 0 || Number(score) > max);

  async function send() {
    setBusy(true);
    setError(null);
    try {
      await api("/mark-edit-requests", {
        body: { mark_id: mark.id, new_score: absent ? null : Number(score), new_is_absent: absent, reason: reason.trim() },
      });
      onSent();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Sheet title={t("marks.changeTitle", { name })} onClose={onClose}>
      <p className="m-0 text-[14px] text-muted">{t("marks.changeHelp")}</p>
      <div className="flex items-end gap-2.5">
        <Field label={t("marks.newScore", { max })} htmlFor="new-score">
          <input id="new-score" type="number" inputMode="decimal" step="0.5" disabled={absent} className={inputCls} value={absent ? "" : score} onChange={(e) => setScore(e.target.value)} />
        </Field>
        <button
          type="button"
          aria-pressed={absent}
          onClick={() => setAbsent(!absent)}
          className={cx("h-12 shrink-0 rounded-xl border-[1.5px] px-4 text-[14px] font-extrabold", absent ? "border-a-solid bg-a-bg text-a-fg" : "border-line text-muted")}
        >
          {t("marks.absent")}
        </button>
      </div>
      <Field label={t("leave.reason")} htmlFor="why">
        <input id="why" className={inputCls} placeholder={t("marks.reasonHint")} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      {error && <ErrorNote error={error} />}
      <Button size="lg" busy={busy} disabled={bad || reason.trim().length < 3} onClick={send}>
        {t("marks.sendToPrincipal")}
      </Button>
    </Sheet>
  );
}
