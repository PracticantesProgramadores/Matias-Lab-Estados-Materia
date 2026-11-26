import { SIMULATOR_PRESSURE_RANGE_PA, PRESSURE_SCALE_NAMES, PRESSURE_UNIT_OPTIONS, formatPressure } from '@/lib/units';
import ConversionHandle from '@/components/conversion/ConversionHandle';
import SimulatorColumn from '@/components/conversion/SimulatorColumn';

interface PressureSimulatorProps {
  pa: number;
  onPaChange: (pa: number) => void;
}

const { max } = SIMULATOR_PRESSURE_RANGE_PA;

function Cylinder({ fraction }: { fraction: number }) {
  const percent = fraction * 100;
  return (
    <div className="relative h-44 w-11 overflow-hidden rounded-lg border border-ink-200 bg-white">
      <div
        className="absolute inset-x-0 bottom-0 bg-ink-100 transition-[height] duration-300"
        style={{ height: `${percent}%` }}
      />
      <div
        className="absolute inset-x-0 h-2 bg-ink-700 transition-[bottom] duration-300"
        style={{ bottom: `calc(${percent}% - ${fraction * 8}px)` }}
      />
    </div>
  );
}

export default function PressureSimulator({ pa, onPaChange }: PressureSimulatorProps) {
  const fraction = pa / max;

  return (
    <div className="flex flex-col gap-4 rounded-2xl bg-paper-100 p-5">
      <div className="grid grid-cols-3 gap-3">
        {PRESSURE_UNIT_OPTIONS.map((option) => (
          <SimulatorColumn
            key={option.value}
            reading={formatPressure(pa, option.value)}
            label={PRESSURE_SCALE_NAMES[option.value]}
          >
            <Cylinder fraction={fraction} />
          </SimulatorColumn>
        ))}
      </div>
      <ConversionHandle
        fraction={fraction}
        label="Varita de presión"
        onChange={(next) => onPaChange(next * max)}
      />
    </div>
  );
}
