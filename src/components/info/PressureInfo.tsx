import { useState } from 'react';
import PressureSimulator from '@/components/conversion/PressureSimulator';
import { ATM_IN_PA, formatPressure } from '@/lib/units';

const START_PA = ATM_IN_PA;

export default function PressureInfo() {
  const [pa, setPa] = useState(START_PA);

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm leading-relaxed text-gray-700">
        La presión se puede medir con distintas unidades. Mueve la varita para ver cómo cambia cada lectura entre
        0 atm y 1 atm.
      </p>
      <PressureSimulator pa={pa} onPaChange={setPa} />
      <ul className="flex flex-col gap-2 rounded-xl bg-ink-50 p-4 text-sm text-ink-800">
        <li>1 atm = {formatPressure(ATM_IN_PA, 'Pa')}</li>
        <li>1 atm = {formatPressure(ATM_IN_PA, 'PSI')}</li>
      </ul>
    </div>
  );
}
