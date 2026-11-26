import { useRef, type KeyboardEvent, type PointerEvent } from 'react';

const KEY_STEP = 0.02;

interface ConversionHandleProps {
  fraction: number;
  onChange: (fraction: number) => void;
  label: string;
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export default function ConversionHandle({ fraction, onChange, label }: ConversionHandleProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const updateFromPointer = (event: PointerEvent<HTMLDivElement>) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    onChange(clamp((event.clientX - rect.left) / rect.width));
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = true;
    updateFromPointer(event);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (dragging.current) updateFromPointer(event);
  };

  const handlePointerUp = () => {
    dragging.current = false;
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Home') onChange(0);
    else if (event.key === 'End') onChange(1);
    else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      onChange(clamp(fraction + KEY_STEP));
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      onChange(clamp(fraction - KEY_STEP));
    }
  };

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(fraction * 100)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onKeyDown={handleKeyDown}
      className="relative h-6 w-full cursor-ew-resize touch-none rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-400"
    >
      <div className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-ink-200" />
      <div
        className="absolute top-1/2 h-3 w-8 rounded-full bg-ink-600 shadow-md transition-[left] duration-150"
        style={{ left: `${fraction * 100}%`, transform: 'translate(-50%, -50%)' }}
      />
    </div>
  );
}
