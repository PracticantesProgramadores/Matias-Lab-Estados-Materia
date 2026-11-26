import { useEffect, useState } from 'react';
import AppHeader from '@/components/AppHeader';
import ControlPanel from '@/components/ControlPanel';
import SimulationCanvas from '@/components/SimulationCanvas';
import { NO_MATERIAL, type Material } from '@/data/materials';
import {
  DEFAULT_PRESSURE_PA,
  DEFAULT_TEMPERATURE_C,
  EXTENDED_TEMPERATURE_RANGE_C,
  TEMPERATURE_RANGE_C,
  clampTo,
  formatPressure,
  formatTemperature,
} from '@/lib/units';
import type { PressureUnit, TemperatureUnit, ViewMode } from '@/types/lab';

function App() {
  const [temperatureC, setTemperatureC] = useState(DEFAULT_TEMPERATURE_C);
  const [temperatureUnit, setTemperatureUnit] = useState<TemperatureUnit>('C');
  const [thousandsEnabled, setThousandsEnabled] = useState(false);
  const [pressurePa, setPressurePa] = useState(DEFAULT_PRESSURE_PA);
  const [pressureUnit, setPressureUnit] = useState<PressureUnit>('atm');
  const [material, setMaterial] = useState<Material>(NO_MATERIAL);
  const [viewMode, setViewMode] = useState<ViewMode>('macro');
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('ciberlab-theme') === 'dark');

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('ciberlab-theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  const temperatureRange = thousandsEnabled ? EXTENDED_TEMPERATURE_RANGE_C : TEMPERATURE_RANGE_C;

  const handleThousandsChange = (enabled: boolean) => {
    setThousandsEnabled(enabled);
    if (!enabled) setTemperatureC((celsius) => clampTo(celsius, TEMPERATURE_RANGE_C));
  };

  return (
    <div className="flex min-h-screen flex-col lg:h-screen lg:overflow-hidden">
      <AppHeader darkMode={darkMode} onToggleTheme={() => setDarkMode((enabled) => !enabled)} />
      <div className="flex flex-1 flex-col lg:min-h-0 lg:flex-row">
        <aside className="w-full shrink-0 border-b border-ink-100 p-4 lg:w-[24%] lg:min-w-[300px] lg:max-w-[360px] lg:overflow-y-auto lg:border-b-0 lg:border-r">
          <ControlPanel
            temperatureC={temperatureC}
            temperatureUnit={temperatureUnit}
            temperatureRange={temperatureRange}
            thousandsEnabled={thousandsEnabled}
            onThousandsChange={handleThousandsChange}
            pressurePa={pressurePa}
            pressureUnit={pressureUnit}
            material={material}
            viewMode={viewMode}
            onTemperatureChange={setTemperatureC}
            onTemperatureUnitChange={setTemperatureUnit}
            onPressureChange={setPressurePa}
            onPressureUnitChange={setPressureUnit}
            onMaterialChange={setMaterial}
            onViewModeChange={setViewMode}
          />
        </aside>
        <main className="flex-1 p-4 sm:p-6 lg:min-h-0">
          <SimulationCanvas
            material={material}
            temperatureC={temperatureC}
            pressurePa={pressurePa}
            viewMode={viewMode}
            temperatureLabel={formatTemperature(temperatureC, temperatureUnit)}
            pressureLabel={formatPressure(pressurePa, pressureUnit)}
            onReset={() => setMaterial(NO_MATERIAL)}
          />
        </main>
      </div>
    </div>
  );
}

export default App;