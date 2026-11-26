import { useEffect, useState } from 'react';
import { NO_MATERIAL, type Material } from '@/data/materials';
import type { SimulationTelemetry } from '@/types/lab';

interface NanoLensOverlayProps {
  active: boolean;
  material: Material;
  telemetry: SimulationTelemetry;
}

const STATE_LABELS: Record<SimulationTelemetry['primaryState'], string> = {
  solid: 'Red cristalina acoplada',
  liquid: 'Fluido desordenado con adhesión',
  gas: 'Dispersión libre con colisiones',
  plasma: 'Gas ionizado (balance por EA)',
};

function pct(ratio: number): string {
  return `${Math.round(Math.max(0, Math.min(1, ratio)) * 100)}%`;
}

/**
 * Superposición óptica de la escala nanoscópica:
 * - Anima la entrada y salida de la lente circular sobre el visor.
 * - Aplica blur mediante backdrop-filter exclusivamente fuera de la lente.
 * - Renderiza una leyenda nítida que reporta disociación térmica, captura de
 *   electrones según afinidad electrónica (EA) y reactividad del aire (N2/O2).
 */
export default function NanoLensOverlay({
  active,
  material,
  telemetry,
}: NanoLensOverlayProps) {
  const [rendered, setRendered] = useState(active);
  const [engaged, setEngaged] = useState(false);

  useEffect(() => {
    if (active) {
      setRendered(true);
      const raf = requestAnimationFrame(() => {
        setEngaged(true);
      });
      return () => cancelAnimationFrame(raf);
    } else {
      setEngaged(false);
      const timer = window.setTimeout(() => {
        setRendered(false);
      }, 460);
      return () => window.clearTimeout(timer);
    }
  }, [active]);

  if (!rendered) return null;

  const props = material.properties;
  const hasMaterial = material.id !== NO_MATERIAL.id && Boolean(props);
  const showPlasmaLegend =
    (hasMaterial && (telemetry.primaryState === 'plasma' || telemetry.ionizationFraction > 0.05)) ||
    telemetry.airIonizationFraction > 0.1;

  const isPolyatomic = Boolean(props && props.molecularStructure !== 'monoatomic');
  const airIonized = telemetry.airIonizationFraction > 0.12;

  return (
    <div
      style={{ '--lens-r': 'min(31%, 172px)' } as React.CSSProperties}
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {/* Blur exterior recortado con máscara radial; interior de la lente 100% nítido */}
      <div
        style={{
          backdropFilter: 'blur(7px)',
          WebkitBackdropFilter: 'blur(7px)',
          maskImage:
            'radial-gradient(circle at 50% 50%, transparent var(--lens-r), rgba(0,0,0,0.92) calc(var(--lens-r) + 4px), black calc(var(--lens-r) + 18px))',
          WebkitMaskImage:
            'radial-gradient(circle at 50% 50%, transparent var(--lens-r), rgba(0,0,0,0.92) calc(var(--lens-r) + 4px), black calc(var(--lens-r) + 18px))',
        }}
        className={`absolute inset-0 bg-slate-950/40 transition-opacity duration-500 ease-out ${
          engaged ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Lente óptica animada sobre el visor */}
      <div
        style={{
          width: 'calc(var(--lens-r) * 2)',
          height: 'calc(var(--lens-r) * 2)',
        }}
        className={`absolute top-1/2 left-1/2 transition-all duration-500 ease-out ${
          engaged
            ? '-translate-x-1/2 -translate-y-1/2 scale-100 opacity-100'
            : 'translate-x-[35%] -translate-y-[85%] scale-110 opacity-0'
        }`}
      >
        <div
          style={{
            transform: 'rotate(-36deg)',
            transformOrigin: 'left center',
          }}
          className="absolute top-[22%] left-[84%] h-4 w-28 rounded-r-full border border-slate-500/70 bg-gradient-to-b from-slate-600 via-slate-800 to-slate-950 shadow-lg"
        />

        <div className="relative h-full w-full rounded-full border-[7px] border-slate-600/90 shadow-[0_0_0_2px_rgba(15,23,42,0.9),0_18px_45px_rgba(0,0,0,0.75),inset_0_0_18px_rgba(148,163,184,0.28)]">
          <div className="absolute inset-0.5 rounded-full border border-slate-300/35" />
          <div
            style={{
              background:
                'linear-gradient(135deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.02) 32%, transparent 60%)',
            }}
            className="absolute inset-0 rounded-full"
          />
          <div className="absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-slate-700/80 bg-slate-900/90 px-3 py-0.5 text-[11px] font-medium tracking-wide text-slate-200 shadow">
            Escala Nanoscópica · Visor Óptico
          </div>
        </div>
      </div>

      {/* Leyenda fuera del área de la lente y por encima del blur (100% nítida) */}
      <aside
        aria-label="Leyenda de partículas"
        className={`absolute top-3 right-3 z-20 w-64 rounded-2xl border border-slate-700/80 bg-slate-900/92 p-3.5 text-xs text-slate-100 shadow-xl backdrop-blur-md transition-all duration-500 ${
          engaged ? 'translate-y-0 opacity-100' : '-translate-y-2 opacity-0'
        }`}
      >
        <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-1.5">
          <span className="font-semibold tracking-wide text-slate-200">Leyenda molecular</span>
          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
            Nano
          </span>
        </div>

        <ul className="space-y-2">
          {/* Compuesto seleccionado y su estado de disociación */}
          {hasMaterial && props ? (
            <>
              <li className="flex items-start gap-2.5">
                <span
                  style={{ backgroundColor: props.nanoMoleculeColor }}
                  className="mt-0.5 h-3 w-3 shrink-0 rounded-full ring-2 ring-white/20"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-slate-100">
                    {material.label}{' '}
                    <span className="font-mono text-[11px] text-slate-400">({material.formula})</span>
                  </p>
                  <p className="truncate text-[10px] text-slate-400">
                    {STATE_LABELS[telemetry.primaryState]}
                  </p>
                  {isPolyatomic && telemetry.dissociationFraction > 0.04 && (
                    <p className="mt-0.5 text-[10px] text-amber-300/90">
                      Disociación ({props.dissociatedSpeciesLabel}): {pct(telemetry.dissociationFraction)}
                    </p>
                  )}
                </div>
              </li>

              {isPolyatomic && props.nanoCompanionColor !== props.nanoMoleculeColor && (
                <li className="flex items-center gap-2.5">
                  <span
                    style={{ backgroundColor: props.nanoCompanionColor }}
                    className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/20"
                  />
                  <span className="text-[11px] text-slate-300">
                    Átomos enlazados / disociados ({props.dissociatedSpeciesLabel})
                  </span>
                </li>
              )}
            </>
          ) : (
            <li className="text-[11px] text-slate-400">Sin compuesto seleccionado</li>
          )}

          {/* Aire de fondo reactivo dentro de la caja */}
          <li className="flex items-start gap-2.5">
            <span
              className={`mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full ring-1 ${
                airIonized
                  ? 'bg-amber-400 ring-amber-200/40'
                  : 'bg-slate-400/75 ring-slate-300/30'
              }`}
            />
            <div className="min-w-0 flex-1">
              <p className="font-medium text-slate-200">
                Aire <span className="font-mono text-[11px] text-slate-400">(N₂ / O₂)</span>
              </p>
              <p className="text-[10px] text-slate-400">
                {airIonized
                  ? `Ionizado (${pct(telemetry.airIonizationFraction)}): N₂⁺, O₂⁺, O⁻, e⁻`
                  : 'Medio de fondo reactivo'}
              </p>
            </div>
          </li>

          {/* Desglose iónico basado en afinidad electrónica (EA) */}
          {showPlasmaLegend && (
            <>
              <li className="border-t border-slate-800 pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300/90">
                Balance de carga (EA)
              </li>

              {hasMaterial && props ? (
                <>
                  <li className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        style={{ backgroundColor: props.nanoCationColor }}
                        className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-slate-950"
                      >
                        +
                      </span>
                      <span className="text-slate-200">Cationes ({material.formula}⁺)</span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-300">
                      {pct(telemetry.cationRatio)}
                    </span>
                  </li>

                  <li className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        style={{ backgroundColor: props.nanoAnionColor }}
                        className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-slate-950"
                      >
                        −
                      </span>
                      <span className="text-slate-200">
                        Aniones (EA {props.electronAffinityEv.toFixed(2)} eV)
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-300">
                      {pct(telemetry.anionRatio)}
                    </span>
                  </li>

                  <li className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 shrink-0 rounded-full bg-sky-400 shadow-[0_0_6px_#38bdf8]" />
                      <span className="text-slate-200">Electrones libres (e⁻)</span>
                    </div>
                    <span className="font-mono text-[11px] text-sky-300">
                      {pct(telemetry.freeElectronRatio)}
                    </span>
                  </li>
                </>
              ) : (
                <li className="text-[11px] text-slate-300">
                  Plasma de aire: cationes N₂⁺/O₂⁺, aniones O⁻ y e⁻ libres
                </li>
              )}
            </>
          )}
        </ul>
      </aside>
    </div>
  );
}