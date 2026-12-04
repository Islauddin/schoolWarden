import type { ButtonHTMLAttributes, ReactNode } from "react";
import { useTranslation } from "react-i18next";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
export { cx };

type Variant = "primary" | "accent" | "outline" | "ghost" | "danger";
const variants: Record<Variant, string> = {
  primary: "bg-brand text-white hover:bg-brand-dark disabled:bg-brand/50",
  accent: "bg-marigold text-ink hover:bg-marigold-dark disabled:opacity-50",
  outline: "border-[1.5px] border-blank bg-white text-ink hover:bg-paper disabled:opacity-50",
  ghost: "text-brand hover:bg-brand-soft/50 disabled:opacity-50",
  danger: "border-[1.5px] border-a-solid bg-white text-a-fg hover:bg-a-bg disabled:opacity-50",
};

export function Button({
  variant = "primary",
  size = "md",
  className,
  busy,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg"; busy?: boolean }) {
  return (
    <button
      type="button"
      disabled={busy || rest.disabled}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-[14px] font-extrabold transition-colors disabled:cursor-not-allowed",
        size === "lg" && "h-14 px-6 text-[17px]",
        size === "md" && "h-11 px-4 text-[15px]",
        size === "sm" && "h-10 rounded-[10px] px-3 text-[13px]",
        variants[variant],
        className,
      )}
      {...rest}
    >
      {busy && <Spinner small />}
      {children}
    </button>
  );
}

export function Card({ children, className, as: As = "div" }: { children: ReactNode; className?: string; as?: "div" | "section" }) {
  return <As className={cx("rounded-[18px] border border-line bg-white p-4", className)}>{children}</As>;
}

export type Tone = "p" | "a" | "l" | "h" | "off" | "brand" | "muted";
const tones: Record<Tone, string> = {
  p: "bg-p-bg text-p-fg",
  a: "bg-a-bg text-a-fg",
  l: "bg-l-bg text-l-fg",
  h: "bg-h-bg text-h-fg",
  off: "bg-off-bg text-off-fg",
  brand: "bg-brand-soft text-brand-dark",
  muted: "bg-track text-muted",
};

export function Pill({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cx("inline-flex items-center rounded-full px-2.5 py-1 text-[12.5px] font-extrabold", tones[tone], className)}>
      {children}
    </span>
  );
}

export function Bar({ pct, tone = "brand" }: { pct: number; tone?: "brand" | "marigold" | "a" }) {
  const color = tone === "brand" ? "bg-brand" : tone === "marigold" ? "bg-marigold" : "bg-a-solid";
  return (
    <div className="h-1.5 rounded-full bg-track" role="presentation">
      <div className={cx("h-1.5 rounded-full", color)} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
    </div>
  );
}

export function Spinner({ small }: { small?: boolean }) {
  return (
    <span
      className={cx(
        "inline-block animate-spin rounded-full border-2 border-current border-r-transparent",
        small ? "h-4 w-4" : "h-7 w-7 text-brand",
      )}
      role="status"
      aria-label="Loading"
    />
  );
}

export function Loading() {
  return (
    <div className="flex justify-center py-16">
      <Spinner />
    </div>
  );
}

export function ErrorNote({ error, onRetry }: { error: Error | string; onRetry?: () => void }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="flex items-start justify-between gap-3 rounded-[14px] bg-a-bg p-3.5 text-[14px] text-a-fg">
      <span className="font-semibold">{typeof error === "string" ? error : error.message}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="shrink-0 font-extrabold underline">
          {t("common.retry")}
        </button>
      )}
    </div>
  );
}

export function Note({ tone = "l", children }: { tone?: "l" | "p" | "h" | "a"; children: ReactNode }) {
  return <div className={cx("rounded-[10px] px-3 py-2 text-[13px] leading-relaxed", tones[tone])}>{children}</div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-[18px] border border-dashed border-blank p-6 text-center text-[14px] text-muted">{children}</div>;
}

export function Stat({ label, value, sub, subTone }: { label: string; value: ReactNode; sub?: ReactNode; subTone?: "p" | "a" }) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl border border-line bg-white p-3">
      <div className="text-[12px] text-muted">{label}</div>
      <div className="num text-[22px] font-extrabold leading-tight">{value}</div>
      {sub && (
        <div className={cx("text-[11.5px] font-bold", subTone === "p" ? "text-p-fg" : subTone === "a" ? "text-a-fg" : "text-muted")}>
          {sub}
        </div>
      )}
    </div>
  );
}

/** Bottom sheet on phones, centred dialog on laptops. */
export function Sheet({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/55 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex w-full max-w-md flex-col gap-3.5 rounded-t-3xl bg-white px-5 pb-8 pt-6 sm:rounded-3xl sm:pb-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-[20px] font-extrabold">{title}</div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, htmlFor, children, hint }: { label: string; htmlFor: string; children: ReactNode; hint?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-[13px] font-bold text-muted">
        {label}
      </label>
      {children}
      {hint && <div className="text-[12px] text-muted">{hint}</div>}
    </div>
  );
}

export const inputCls =
  "h-12 w-full rounded-xl border-[1.5px] border-line bg-white px-3.5 text-[16px] font-semibold text-ink outline-none focus:border-brand";

export function PageTitle({ title, sub, back, right }: { title: string; sub?: string; back?: () => void; right?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-2.5">
      {back && (
        <button
          type="button"
          onClick={back}
          aria-label={t("common.back")}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] border border-line bg-white"
        >
          <Icon name="back" />
        </button>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <h1 className="m-0 truncate text-[20px] font-extrabold leading-tight">{title}</h1>
        {sub && <div className="truncate text-[13px] text-muted">{sub}</div>}
      </div>
      {right}
    </div>
  );
}

const paths: Record<string, ReactNode> = {
  home: <path d="M3 11l9-7 9 7v9H3z" />,
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  trend: <path d="M3 17l6-6 4 4 8-8" />,
  rupee: <path d="M6 4h12M6 9h12M6 4h3a5 5 0 0 1 0 10H6l8 7" />,
  more: (
    <>
      <circle cx="5" cy="12" r="1.5" />
      <circle cx="12" cy="12" r="1.5" />
      <circle cx="19" cy="12" r="1.5" />
    </>
  ),
  check: <path d="M5 12l5 5 9-10" />,
  back: <path d="M15 6l-6 6 6 6" />,
  next: <path d="M9 6l6 6-6 6" />,
  down: <path d="M6 9l6 6 6-6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  bell: (
    <>
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8" />
      <path d="M10 20a2 2 0 0 0 4 0" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </>
  ),
  register: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="2" />
      <path d="M8 8l2 2 4-4M8 15h8" />
    </>
  ),
  marks: <path d="M4 20h16M6 16V9M11 16V5M16 16v-4" />,
  inbox: <path d="M4 13l3-8h10l3 8v6H4zM4 13h5l1 2h4l1-2h5" />,
  dashboard: (
    <>
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </>
  ),
  logout: <path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" />,
  shield: (
    <>
      <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
      <path d="M9 12l2 2 4-4" />
    </>
  ),
};

export function Icon({ name, size = 20, stroke = 2.2, className }: { name: keyof typeof paths; size?: number; stroke?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {paths[name]}
    </svg>
  );
}
