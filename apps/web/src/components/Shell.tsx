import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, Outlet } from "react-router";
import { useMe } from "../auth";
import { LogoMark, Wordmark } from "./Logo";
import { Icon, cx } from "./ui";

export interface NavItem {
  to: string;
  label: string;
  icon: Parameters<typeof Icon>[0]["name"];
  end?: boolean;
}

/**
 * One layout for every role: a brand sidebar on laptops, a bottom tab bar on phones.
 * `wide` lets laptop-first screens (principal) use the full width; phone-first ones stay readable.
 */
export function Shell({ nav, base, wide, children }: { nav: NavItem[]; base: string; wide?: boolean; children?: ReactNode }) {
  const me = useMe();
  const { t } = useTranslation();
  const more: NavItem = { to: `${base}/more`, label: t("nav.more"), icon: "more" };
  const all = [...nav, more];
  const tabs = [...nav.slice(0, 4), more]; // phones: four tabs + More

  return (
    <div className="min-h-dvh lg:flex">
      <aside className="hidden w-60 shrink-0 flex-col gap-7 bg-brand px-4 py-7 text-white lg:flex">
        <div className="flex items-center gap-2.5 px-2">
          <LogoMark size={36} onDark />
          <div className="flex min-w-0 flex-col">
            <Wordmark className="text-[20px]" />
            <span className="truncate text-[12px] text-brand-muted">{me.school_name}</span>
          </div>
        </div>
        <nav className="flex flex-col gap-1 text-[15px] font-semibold" aria-label={t("nav.main")}>
          {all.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) =>
                cx(
                  "flex items-center gap-2.5 rounded-[10px] px-3 py-2.5",
                  isActive ? "bg-white font-extrabold text-brand" : "text-brand-soft hover:bg-white/10",
                )
              }
            >
              <Icon name={n.icon} size={19} />
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto px-2 text-[12px] text-brand-muted">{t("brand.tagline")}</div>
      </aside>

      <main
        className={cx(
          "mx-auto flex w-full flex-col gap-3.5 px-4 pb-28 pt-5 lg:pb-10 lg:pt-8",
          wide ? "max-w-6xl lg:px-8" : "max-w-xl",
        )}
      >
        {children ?? <Outlet />}
      </main>

      <nav
        aria-label={t("nav.main")}
        className="fixed inset-x-0 bottom-0 z-40 flex justify-around border-t border-line bg-white px-1.5 pb-[max(env(safe-area-inset-bottom),14px)] pt-2 lg:hidden"
      >
        {tabs.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            className={({ isActive }) =>
              cx(
                "flex min-h-11 min-w-14 flex-col items-center gap-0.5 text-[11.5px]",
                isActive ? "font-extrabold text-brand" : "font-semibold text-muted",
              )
            }
          >
            <Icon name={n.icon} size={22} />
            {n.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
