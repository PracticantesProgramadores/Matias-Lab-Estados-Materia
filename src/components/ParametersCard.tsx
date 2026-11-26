import { Gauge, Thermometer, Wind } from 'lucide-react';
import { useState } from 'react';
import ControlCard from '@/components/ControlCard';
import InfoModal from '@/components/InfoModal';
import MillaresToggle from '@/components/MillaresToggle';
import ParameterSlider from '@/components/ParameterSlider';
import PressureInfo from '@/components/info/PressureInfo';
import TemperatureInfo from '@/components/info/TemperatureInfo';
import {
  PRESSURE_DECIMALS,
  PRESSURE_RANGE_PA,
  PRESSURE_UNIT_OPTIONS,
  TEMPERATURE_DECIMALS,
  TEMPERATURE_UNIT_OPTIONS,
  pressureFromInput,
  pressureInUnit,
  temperatureFromInput,
  temperatureInUnit,
} from '@/lib/units';
import type { Range } from '@/lib/units';
import type { PressureUnit, TemperatureUnit } from '@/types/lab';

type InfoTopic = 'temperature' | 'pressure';

const TEMPERATURE_STEP = 0.01;
const PRESSURE_STEP = 1;

interface ParametersCardProps {
  temperatureC: number;
  temperatureUnit: TemperatureUnit;
  temperatureRange: Range;
  thousandsEnabled: boolean;
  onThousandsChange: (enabled: boolean) => void;
  pressurePa: number;
  pressureUnit: PressureUnit;
  onTemperatureChange: (celsius: number) => void;
  onTemperatureUnitChange: (unit: TemperatureUnit) => void;
  onPressureChange: (pa: number) => void;
  onPressureUnitChange: (unit: PressureUnit) => void;
}

export default function ParametersCard({
  temperatureC,
  temperatureUnit,
  temperatureRange,
  thousandsEnabled,
  onThousandsChange,
  pressurePa,
  pressureUnit,
  onTemperatureChange,
  onTemperatureUnitChange,
  onPressureChange,
  onPressureUnitChange,
}: ParametersCardProps) {
  const [infoTopic, setInfoTopic] = useState<InfoTopic | null>(null);

  return (
    <ControlCard title="Parámetros" icon={Gauge}>
      <ParameterSlider
        icon={Thermometer}
        label="Temperatura"
        value={temperatureC}
        min={temperatureRange.min}
        max={temperatureRange.max}
        step={TEMPERATURE_STEP}
        onValueChange={onTemperatureChange}
        displayValue={temperatureInUnit(temperatureC, temperatureUnit)}
        decimals={TEMPERATURE_DECIMALS}
        onDisplayCommit={(input) =>
          onTemperatureChange(temperatureFromInput(input, temperatureUnit, temperatureRange))
        }
        unitOptions={TEMPERATURE_UNIT_OPTIONS}
        unit={temperatureUnit}
        onUnitChange={onTemperatureUnitChange}
        onInfo={() => setInfoTopic('temperature')}
        headerExtra={<MillaresToggle checked={thousandsEnabled} onChange={onThousandsChange} />}
      />
      <hr className="my-4 border-ink-100" />
      <ParameterSlider
        icon={Wind}
        label="Presión"
        value={pressurePa}
        min={PRESSURE_RANGE_PA.min}
        max={PRESSURE_RANGE_PA.max}
        step={PRESSURE_STEP}
        onValueChange={onPressureChange}
        displayValue={pressureInUnit(pressurePa, pressureUnit)}
        decimals={PRESSURE_DECIMALS[pressureUnit]}
        onDisplayCommit={(input) => onPressureChange(pressureFromInput(input, pressureUnit))}
        unitOptions={PRESSURE_UNIT_OPTIONS}
        unit={pressureUnit}
        onUnitChange={onPressureUnitChange}
        onInfo={() => setInfoTopic('pressure')}
      />

      {infoTopic === 'temperature' && (
        <InfoModal title="Conversión de temperatura" onClose={() => setInfoTopic(null)}>
          <TemperatureInfo />
        </InfoModal>
      )}
      {infoTopic === 'pressure' && (
        <InfoModal title="Conversión de presión" onClose={() => setInfoTopic(null)}>
          <PressureInfo />
        </InfoModal>
      )}
    </ControlCard>
  );
}
