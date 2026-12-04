import type { Session } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import i18n from "./lib/i18n";
import { api } from "./lib/api";
import { supabase } from "./lib/supabase";

export type Role = "principal" | "accountant" | "teacher" | "parent" | "student";

export interface Child {
  id: string;
  full_name: string;
  relation: string;
  consent_given: boolean;
  section_id: string | null;
  class_name: string | null;
  section_name: string | null;
}

export interface Me {
  id: string;
  full_name: string;
  phone: string;
  preferred_language: "en" | "hi";
  school_id: string;
  school_name: string;
  timezone: string;
  today: string;
  settings: {
    rank_display: "exact" | "percentile" | "off";
    leave_counts_against_attendance: boolean;
    chronic_absence_days: number;
    performance_drop_pct: number;
    weekly_offs: number[];
  };
  roles: Role[];
  class_teacher_of: { id: string; class_name: string; section_name: string }[];
  teaches: { section_id: string; class_name: string; section_name: string; subject_id: string; subject_name: string }[];
  children: Child[];
}

interface Auth {
  session: Session | null | undefined; // undefined while checking
  me: Me | null;
  meError: string | null;
  refreshMe: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [me, setMe] = useState<Me | null>(null);
  const [meError, setMeError] = useState<string | null>(null);

  const refreshMe = useCallback(async () => {
    try {
      const m = await api<Me>("/me");
      setMe(m);
      setMeError(null);
      if (!localStorage.getItem("sw-lang")) i18n.changeLanguage(m.preferred_language);
    } catch (e) {
      setMe(null);
      setMeError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id;
  useEffect(() => {
    if (userId) refreshMe();
    else setMe(null);
  }, [userId, refreshMe]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setMe(null);
  }, []);

  return (
    <AuthContext.Provider value={{ session, me, meError, refreshMe, signOut }}>{children}</AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth outside AuthProvider");
  return ctx;
}

/** The signed-in user's profile; only use under a route that has already loaded it. */
export function useMe(): Me {
  const { me } = useAuth();
  if (!me) throw new Error("useMe before /me loaded");
  return me;
}

export const homeFor = (roles: Role[]) =>
  roles.includes("principal")
    ? "/principal"
    : roles.includes("teacher")
      ? "/teacher"
      : roles.includes("accountant")
        ? "/office"
        : roles.includes("parent")
          ? "/parent"
          : "/no-access";
