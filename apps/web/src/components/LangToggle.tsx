import { useTranslation } from "react-i18next";
import { cx } from "./ui";

export function LangToggle({ onDark }: { onDark?: boolean }) {
  const { i18n } = useTranslation();
  const set = (lng: "en" | "hi") => {
    localStorage.setItem("sw-lang", lng);
    i18n.changeLanguage(lng);
  };
  const btn = (lng: "en" | "hi", label: string) => {
    const on = i18n.language === lng;
    return (
      <button
        type="button"
        lang={lng}
        aria-pressed={on}
        onClick={() => set(lng)}
        className={cx(
          "min-h-9 px-3 py-2 text-[13px] font-bold",
          on ? (onDark ? "bg-white text-brand" : "bg-brand text-white") : onDark ? "text-white" : "text-brand",
        )}
      >
        {label}
      </button>
    );
  };
  return (
    <div className={cx("flex overflow-hidden rounded-full border", onDark ? "border-brand-line" : "border-line bg-white")}>
      {btn("en", "EN")}
      {btn("hi", "हिन्दी")}
    </div>
  );
}
