import { Info } from 'lucide-react';

interface InfoButtonProps {
  label: string;
  onClick: () => void;
}

export default function InfoButton({ label, onClick }: InfoButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="rounded-full p-1 text-gray-500 transition-colors duration-200 hover:bg-ink-50 hover:text-ink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-400"
    >
      <Info className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}
