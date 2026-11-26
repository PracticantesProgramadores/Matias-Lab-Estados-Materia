import { useState, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import InfoButton from '@/components/InfoButton';
import SegmentedControl from '@/components/SegmentedControl';
import { toInputText } from '@/lib/units';

interface ParameterSliderProps<T extends string> {
  icon: LucideIcon;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onValueChange: (value: number) => void;
  displayValue: number;
  decimals: number;
  onDisplayCommit: (input: number) => void;
  unitOptions: { value: T; label: string }[];
  unit: T;
  onUnitChange: (unit: T) => void;
  onInfo: () => void;
  headerExtra?: ReactNode;
}

function parseDecimal(text: string): number | null {
  const normalized = text.trim().replace(',', '.');
  if (normalized === '') return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export default function ParameterSlider<T extends string>({
  icon: Icon,
  label,
  value,
  min,
  max,
  step,
  onValueChange,
  displayValue,
  decimals,
  onDisplayCommit,
  unitOptions,
  unit,
  onUnitChange,
  onInfo,
  headerExtra,
}: ParameterSliderProps<T>) {
  const [draft, setDraft] = useState<string | null>(null);
  const unitSymbol = unitOptions.find((option) => option.value === unit)?.label ?? '';

  const commitDraft = () => {
    if (draft !== null) {
      const parsed = parseDecimal(draft);
      if (parsed !== null) onDisplayCommit(parsed);
    }
    setDraft(null);
  };

  return (
    <div className="parameter-slider">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-medium text-gray-700">
          <Icon className="h-4 w-4 text-ink-600" aria-hidden="true" />
          {label}
        </span>
        {headerExtra}
      </div>
      <div className="parameter-slider-body mt-2 flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-1.5">
          <input
            type="text"
            inputMode="decimal"
            aria-label={`Valor de ${label.toLowerCase()}`}
            value={draft ?? toInputText(displayValue, decimals)}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commitDraft}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
              if (event.key === 'Escape') setDraft(null);
            }}
            className="w-28 rounded-lg bg-transparent px-1 text-2xl font-semibold tabular-nums text-ink-900 transition-colors duration-200 hover:bg-ink-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-ink-400"
          />
          <span className="text-base font-medium text-gray-600">{unitSymbol}</span>
        </div>
        <div className="parameter-unit-controls flex items-center justify-end gap-1">
          <InfoButton label={`Ayuda sobre ${label.toLowerCase()}`} onClick={onInfo} />
          <SegmentedControl
            label={`Unidad de ${label.toLowerCase()}`}
            options={unitOptions}
            value={unit}
            onChange={onUnitChange}
            className="w-[148px]"
          />
        </div>
      </div>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onValueChange(Number(event.target.value))}
        className="lab-range relative top-3 mt-5"
      />
      <p className="mt-1 h-4" aria-hidden="true" />
    </div>
  );
}
