import { useState } from 'react';
import ThermometerSimulator from '@/components/conversion/ThermometerSimulator';
import { SIMULATOR_TEMPERATURE_RANGE_C, TEMPERATURE_DECIMALS, toInputText } from '@/lib/units';

const START_CELSIUS = 0;

export default function TemperatureInfo() {
  const [celsius, setCelsius] = useState(START_CELSIUS);
  const { min, max } = SIMULATOR_TEMPERATURE_RANGE_C;

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm leading-relaxed text-gray-700">
        Las tres escalas miden lo mismo con números distintos. Mueve la varita para ver cómo cambia cada lectura
        entre {toInputText(min, TEMPERATURE_DECIMALS)} °C y {toInputText(max, TEMPERATURE_DECIMALS)} °C.
      </p>
      <ThermometerSimulator celsius={celsius} onCelsiusChange={setCelsius} />
      <ul className="flex flex-col gap-2 rounded-xl bg-ink-50 p-4 text-sm text-ink-800">
        <li>Kelvin = °C + 273,15</li>
        <li>Fahrenheit = °C × 1,8 + 32</li>
      </ul>
    </div>
  );
}
