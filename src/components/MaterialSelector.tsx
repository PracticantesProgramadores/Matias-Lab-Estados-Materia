import { Beaker } from 'lucide-react';
import ControlCard from '@/components/ControlCard';
import FormulaBadge from '@/components/FormulaBadge';
import { MATERIALS, NO_MATERIAL, type Material } from '@/data/materials';

interface MaterialSelectorProps {
  value: Material;
  onChange: (material: Material) => void;
}

export default function MaterialSelector({ value, onChange }: MaterialSelectorProps) {
  const hasSelection = value.id !== NO_MATERIAL.id;

  return (
    <ControlCard title="Materiales" icon={Beaker}>
      <div className="materials-grid grid grid-cols-2 gap-2">
        {MATERIALS.map((material, index) => {
          const active = material.id === value.id;
          const isLast = index === MATERIALS.length - 1;
          return (
            <button
              key={material.id}
              type="button"
              aria-label={material.label}
              aria-pressed={active}
              title={material.label}
              onClick={() => onChange(material)}
              className={`flex items-center justify-center gap-2.5 rounded-xl border px-2.5 py-2 text-sm font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-400 ${
                isLast ? 'col-span-2' : ''
              } ${
                active
                  ? 'border-ink-500 bg-ink-50 text-ink-800 shadow-sm'
                  : 'border-ink-100 bg-paper-50 text-gray-700 hover:border-ink-200 hover:bg-white'
              }`}
            >
              <FormulaBadge formula={material.formula} />
              <span className="option-text">{material.label}</span>
            </button>
          );
        })}
      </div>
      <p aria-live="polite" className="mt-3 text-sm leading-relaxed text-gray-600">
        {hasSelection ? value.description : NO_MATERIAL.description}
      </p>
    </ControlCard>
  );
}
