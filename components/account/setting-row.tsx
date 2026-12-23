import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

/** One line in Settings: what it is and its current value. With a form inside, it opens on click. */
export function SettingRow({ icon, title, value, children }: { icon: ReactNode; title: string; value: ReactNode; children?: ReactNode }) {
  const line = (
    <>
      <span className="setting-icon">{icon}</span>
      <span className="setting-copy"><strong>{title}</strong><span>{value}</span></span>
    </>
  );
  if (!children) return <div className="setting-row"><div className="setting-line">{line}</div></div>;
  return (
    <details className="setting-row">
      <summary className="setting-line">{line}<ChevronDown className="setting-chevron" aria-hidden="true" /></summary>
      <div className="setting-form">{children}</div>
    </details>
  );
}
