import { must, supabase } from "./supabase";

export interface Section {
  id: string;
  label: string; // e.g. 7A
  sort: number;
  classTeacherId: string | null;
}

/** Sections of the current academic year, in class order. */
export async function currentSections(): Promise<Section[]> {
  const rows = must(
    await supabase
      .from("sections")
      .select("id, name, class_teacher_id, classes(name, sort_order), academic_years!inner(is_current)")
      .eq("academic_years.is_current", true),
  ) as unknown as { id: string; name: string; class_teacher_id: string | null; classes: { name: string; sort_order: number } }[];
  return rows
    .map((s) => ({ id: s.id, label: `${s.classes.name}${s.name}`, sort: s.classes.sort_order, classTeacherId: s.class_teacher_id }))
    .sort((a, b) => a.sort - b.sort || a.label.localeCompare(b.label));
}

export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
