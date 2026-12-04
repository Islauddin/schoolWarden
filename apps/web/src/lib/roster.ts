import { must, supabase } from "./supabase";

export interface Pupil {
  id: string;
  roll: number | null;
  name: string;
}

/** Active students of a section, in roll order. */
export async function roster(sectionId: string): Promise<Pupil[]> {
  const rows = must(
    await supabase
      .from("enrollments")
      .select("roll_no, students!inner(id, full_name, status)")
      .eq("section_id", sectionId)
      .eq("students.status", "active")
      .order("roll_no"),
  ) as unknown as { roll_no: number | null; students: { id: string; full_name: string } }[];
  return rows.map((r) => ({ id: r.students.id, roll: r.roll_no, name: r.students.full_name }));
}
