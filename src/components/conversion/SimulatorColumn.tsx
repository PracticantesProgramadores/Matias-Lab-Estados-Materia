import type { ReactNode } from 'react';

interface SimulatorColumnProps {
  reading: string;
  label: string;
  children: ReactNode;
}

export default function SimulatorColumn({ reading, label, children }: SimulatorColumnProps) {
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <span className="flex h-10 items-end justify-center text-sm font-semibold leading-tight tabular-nums text-ink-900">
        {reading}
      </span>
      {children}
      <span className="text-xs leading-tight text-gray-600">{label}</span>
    </div>
  );
}
