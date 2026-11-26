import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

interface ControlCardProps {
  title: string;
  icon: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
}

export default function ControlCard({ title, icon: Icon, action, children }: ControlCardProps) {
  return (
    <section className="rounded-2xl border border-ink-100 bg-white p-4 shadow-sm">
      <header className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-base font-semibold text-ink-900">
          <Icon className="h-4 w-4 text-ink-600" aria-hidden="true" />
          {title}
        </h3>
        {action}
      </header>
      <div className="mt-3">{children}</div>
    </section>
  );
}
