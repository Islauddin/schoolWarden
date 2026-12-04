import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Outlet, useOutletContext } from "react-router";
import { useMe, type Child } from "../../auth";
import { Shell } from "../../components/Shell";
import { Empty, Icon } from "../../components/ui";

interface ChildCtx {
  child: Child;
  setChildId: (id: string) => void;
}

export function useChild() {
  return useOutletContext<ChildCtx>();
}

export default function ParentLayout() {
  const me = useMe();
  const { t } = useTranslation();
  const [childId, setId] = useState(() => localStorage.getItem("sw-child"));
  const child = me.children.find((c) => c.id === childId) ?? me.children[0];
  const setChildId = (id: string) => {
    localStorage.setItem("sw-child", id);
    setId(id);
  };

  return (
    <Shell
      base="/parent"
      nav={[
        { to: "/parent", label: t("nav.home"), icon: "home", end: true },
        { to: "/parent/attendance", label: t("nav.attendance"), icon: "calendar" },
        { to: "/parent/marks", label: t("nav.marks"), icon: "trend" },
        { to: "/parent/leave", label: t("nav.leave"), icon: "inbox" },
      ]}
    >
      {child ? <Outlet context={{ child, setChildId } satisfies ChildCtx} /> : <Empty>{t("parent.noChildren")}</Empty>}
    </Shell>
  );
}

/** "Aarav · Class 7A" with a switcher when the parent has more than one child. */
export function ChildSwitcher() {
  const me = useMe();
  const { child, setChildId } = useChild();
  const { t } = useTranslation();
  const label = `${child.full_name.split(" ")[0]} · ${t("common.class")} ${child.class_name ?? ""}${child.section_name ?? ""}`;
  if (me.children.length < 2) return <div className="text-[20px] font-extrabold">{label}</div>;
  return (
    <label className="relative flex items-center gap-1.5 text-[20px] font-extrabold">
      <span className="sr-only">{t("parent.switchChild")}</span>
      {label}
      <Icon name="down" size={16} stroke={2.5} />
      <select
        value={child.id}
        onChange={(e) => setChildId(e.target.value)}
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        {me.children.map((c) => (
          <option key={c.id} value={c.id}>
            {c.full_name}
          </option>
        ))}
      </select>
    </label>
  );
}
