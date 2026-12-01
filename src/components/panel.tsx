import type { ReactNode } from "react";
import { CalendarDays, FileCheck2, Users } from "lucide-react";

export function Panel({ title, subtitle, children, className = "" }: {
  title: string; subtitle?: string; children: ReactNode; className?: string;
}) {
  return <section className={`panel ${className}`}>
    <div className="panel-heading"><div>
      <h3>{className === "approved-staffing" ? <Users size={20} /> : className === "approved-options" ? <FileCheck2 size={20} /> : className === "approved-timeline" ? <CalendarDays size={20} /> : null}{title}</h3>
      {subtitle && <p>{subtitle}</p>}
    </div></div>
    {children}
  </section>;
}
