import {
  SIMULATOR_TEMPERATURE_RANGE_C,
  TEMPERATURE_SCALE_NAMES,
  TEMPERATURE_UNIT_OPTIONS,
  formatTemperature,
} from '@/lib/units';
import ConversionHandle from '@/components/conversion/ConversionHandle';
import SimulatorColumn from '@/components/conversion/SimulatorColumn';

interface ThermometerSimulatorProps {
  celsius: number;
  onCelsiusChange: (celsius: number) => void;
}

const { min, max } = SIMULATOR_TEMPERATURE_RANGE_C;

function Thermometer({ fraction }: { fraction: number }) {
  return (
    <div className="relative h-44 w-9">
      <div className="absolute bottom-3 left-1/2 top-0 w-4 -translate-x-1/2 overflow-hidden rounded-full border border-ink-200 bg-white">
        <div
          className="absolute inset-x-0 bottom-0 bg-error-500 transition-[height] duration-300"
          style={{ height: `${fraction * 100}%` }}
        />
      </div>
      <div className="absolute bottom-0 left-1/2 h-6 w-6 -translate-x-1/2 rounded-full border border-error-700 bg-error-500" />
    </div>
  );
}

export default function ThermometerSimulator({ celsius, onCelsiusChange }: ThermometerSimulatorProps) {
  const fraction = (celsius - min) / (max - min);

  return (
    <div className="flex flex-col gap-4 rounded-2xl bg-paper-100 p-5">
      <div className="grid grid-cols-3 gap-3">
        {TEMPERATURE_UNIT_OPTIONS.map((option) => (
          <SimulatorColumn
            key={option.value}
            reading={formatTemperature(celsius, option.value)}
            label={TEMPERATURE_SCALE_NAMES[option.value]}
          >
            <Thermometer fraction={fraction} />
          </SimulatorColumn>
        ))}
      </div>
      <ConversionHandle
        fraction={fraction}
        label="Varita de temperatura"
        onChange={(next) => onCelsiusChange(min + next * (max - min))}
      />
    </div>
  );
}
