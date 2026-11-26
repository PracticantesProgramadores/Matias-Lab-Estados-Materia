import { FlaskConical, Moon, Sun } from 'lucide-react';

interface AppHeaderProps {
  darkMode: boolean;
  onToggleTheme: () => void;
}

export default function AppHeader({ darkMode, onToggleTheme }: AppHeaderProps) {
  return (
    <header className="flex items-center justify-between border-b border-ink-100 px-6 py-3">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-ink-600 shadow-sm">
          <FlaskConical className="h-5 w-5" aria-hidden="true" />
        </span>
        <span className="text-xl font-semibold text-ink-900">
          Ciber<span className="text-ink-600">Lab</span>
        </span>
      </div>
      <div className="flex items-center gap-4">
        <p className="hidden text-sm text-gray-600 sm:block">Laboratorio virtual de física</p>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={darkMode ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
          title={darkMode ? 'Tema claro' : 'Tema oscuro'}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-ink-100 bg-white text-ink-700 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-ink-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-400"
        >
          {darkMode ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
        </button>
      </div>
    </header>
  );
}
