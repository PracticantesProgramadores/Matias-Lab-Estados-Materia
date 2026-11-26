import { useState } from 'react';
import InfoButton from '@/components/InfoButton';
import InfoModal from '@/components/InfoModal';

const MILLARES_INFO =
  'El estado plasmático describe la separación de las entidades elementales que componen al átomo (Neutrones, Protones y Electrones), lo que requiere una gran cantidad de energía. Del mismo modo, algunas de estas sustancias requieren más energía para cambiar su estado de agregación. Activa la opción para conocer cómo actúa la materia cuando alcanza miles en la escala de temperatura.';

interface MillaresToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export default function MillaresToggle({ checked, onChange }: MillaresToggleProps) {
  const [infoOpen, setInfoOpen] = useState(false);

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 text-xs font-medium text-gray-700 transition-colors duration-200 hover:text-ink-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-400"
      >
        <span>Millares</span>
        <span
          aria-hidden="true"
          className={`relative h-5 w-9 rounded-full transition-colors duration-200 ${checked ? 'bg-ink-600' : 'bg-ink-200'}`}
        >
          <span
            className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform duration-200 ${
              checked ? 'translate-x-4' : 'translate-x-0'
            }`}
          />
        </span>
      </button>
      <InfoButton label="Ayuda sobre la escala en millares" onClick={() => setInfoOpen(true)} />

      {infoOpen && (
        <InfoModal title="Escala en millares" onClose={() => setInfoOpen(false)}>
          <p className="text-sm leading-relaxed text-gray-700">{MILLARES_INFO}</p>
        </InfoModal>
      )}
    </div>
  );
}
