import { Eye, Layers, Microscope, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import ControlCard from '@/components/ControlCard';
import InfoButton from '@/components/InfoButton';
import InfoModal from '@/components/InfoModal';
import type { ViewMode } from '@/types/lab';

interface ViewModeToggleProps {
  value: ViewMode;
  onChange: (mode: ViewMode) => void;
}

const OPTIONS: { mode: ViewMode; label: string; icon: LucideIcon }[] = [
  { mode: 'macro', label: 'Macroscópica', icon: Eye },
  { mode: 'nano', label: 'Nanoscópica', icon: Microscope },
];

export default function ViewModeToggle({ value, onChange }: ViewModeToggleProps) {
  const [infoOpen, setInfoOpen] = useState(false);
  const isNano = value === 'nano';

  return (
    <ControlCard
      title="Escala de vista"
      icon={Layers}
      action={<InfoButton label="Ayuda sobre la escala de vista" onClick={() => setInfoOpen(true)} />}
    >
      <div className="view-toggle-row flex items-center justify-center gap-3">
        <span className="toggle-text text-sm font-medium text-ink-800">Macroscópica</span>
        <div
          role="radiogroup"
          aria-label="Escala de vista"
          className="relative grid h-10 w-20 shrink-0 grid-cols-2 rounded-xl bg-ink-200 p-1"
        >
          <span
            aria-hidden="true"
            className={`absolute bottom-1 left-1 top-1 w-[calc(50%_-_0.25rem)] rounded-lg bg-ink-600 shadow-sm transition-transform duration-300 ease-out ${
              isNano ? 'translate-x-full' : 'translate-x-0'
            }`}
          />
          {OPTIONS.map(({ mode, label, icon: Icon }) => {
            const active = value === mode;
            return (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={label}
                title={label}
                onClick={() => onChange(mode)}
                className={`relative z-10 flex items-center justify-center rounded-lg transition-colors duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-400 ${
                  active ? 'text-white' : 'text-ink-600 hover:text-ink-800'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
              </button>
            );
          })}
        </div>
        <span className="toggle-text text-sm font-medium text-ink-800">Nanoscópica</span>
      </div>

      {infoOpen && (
        <InfoModal title="Escala de vista" onClose={() => setInfoOpen(false)}>
          <div className="flex flex-col gap-4 text-sm leading-relaxed text-gray-700">
            <p>
              <span className="font-semibold text-ink-900">Macroscópica</span> muestra el material tal como se ve a
              simple vista: su forma, su color y su nivel de llenado.
            </p>
            <p>
              <span className="font-semibold text-ink-900">Nanoscópica</span> muestra las partículas que forman el
              material y cómo se mueven. Al subir la temperatura, esas partículas se agitan más.
            </p>
          </div>
        </InfoModal>
      )}
    </ControlCard>
  );
}
