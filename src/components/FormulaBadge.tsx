interface FormulaBadgeProps {
  formula: string;
}

export default function FormulaBadge({ formula }: FormulaBadgeProps) {
  const parts = formula.split(/(\d+)/);
  return (
    <span className="flex h-9 min-w-[2.25rem] items-center justify-center rounded-xl bg-white px-1.5 text-sm font-semibold text-ink-800 ring-1 ring-ink-100">
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <sub key={index} className="text-[0.65em] leading-none">
            {part}
          </sub>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </span>
  );
}
