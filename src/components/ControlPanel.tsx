import MaterialSelector from '@/components/MaterialSelector';
import ParametersCard from '@/components/ParametersCard';
import ViewModeToggle from '@/components/ViewModeToggle';
import type { Material } from '@/data/materials';
import type { Range } from '@/lib/units';
import type { PressureUnit, TemperatureUnit, ViewMode } from '@/types/lab';

interface ControlPanelProps {
  temperatureC: number;
  temperatureUnit: TemperatureUnit;
  temperatureRange: Range;
  thousandsEnabled: boolean;
  onThousandsChange: (enabled: boolean) => void;
  pressurePa: number;
  pressureUnit: PressureUnit;
  material: Material;
  viewMode: ViewMode;
  onTemperatureChange: (celsius: number) => void;
  onTemperatureUnitChange: (unit: TemperatureUnit) => void;
  onPressureChange: (pa: number) => void;
  onPressureUnitChange: (unit: PressureUnit) => void;
  onMaterialChange: (material: Material) => void;
  onViewModeChange: (mode: ViewMode) => void;
}

export default function ControlPanel({
  temperatureC,
  temperatureUnit,
  temperatureRange,
  thousandsEnabled,
  onThousandsChange,
  pressurePa,
  pressureUnit,
  material,
  viewMode,
  onTemperatureChange,
  onTemperatureUnitChange,
  onPressureChange,
  onPressureUnitChange,
  onMaterialChange,
  onViewModeChange,
}: ControlPanelProps) {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold text-ink-900">Panel de control</h2>
      <ParametersCard
        temperatureC={temperatureC}
        temperatureUnit={temperatureUnit}
        temperatureRange={temperatureRange}
        thousandsEnabled={thousandsEnabled}
        onThousandsChange={onThousandsChange}
        pressurePa={pressurePa}
        pressureUnit={pressureUnit}
        onTemperatureChange={onTemperatureChange}
        onTemperatureUnitChange={onTemperatureUnitChange}
        onPressureChange={onPressureChange}
        onPressureUnitChange={onPressureUnitChange}
      />
      <MaterialSelector value={material} onChange={onMaterialChange} />
      <ViewModeToggle value={viewMode} onChange={onViewModeChange} />
    </div>
  );
}
