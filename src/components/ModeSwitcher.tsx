import { Globe, HardDrive } from 'lucide-react';
import type { SearchMode } from '../types/browzira';

interface ModeSwitcherProps {
  mode: SearchMode;
  onChange: (mode: SearchMode) => void;
  compact?: boolean;
}

export function ModeSwitcher({ mode, onChange, compact = false }: ModeSwitcherProps) {
  const items: Array<{
    id: SearchMode;
    label: string;
    shortLabel: string;
    icon: typeof Globe;
  }> = [
    { id: 'internet', label: 'Інтернет (Google)', shortLabel: 'Інтернет', icon: Globe },
    { id: 'documents', label: 'Пошук по ПК', shortLabel: 'По ПК', icon: HardDrive },
  ];

  return (
    <div
      role="tablist"
      aria-label="Режим пошуку"
      className={`inline-flex items-center rounded-lg bg-slate-200/80 dark:bg-slate-800 p-0.5 border border-slate-300/70 dark:border-slate-700 ${
        compact ? 'gap-0.5' : 'gap-1'
      }`}
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active = mode === item.id;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`inline-flex items-center gap-1.5 rounded-md font-medium whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600 ${
              compact ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-xs sm:text-sm'
            } ${
              active
                ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 border border-slate-200/80 dark:border-slate-700'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-transparent'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span>{compact ? item.shortLabel : item.label}</span>
          </button>
        );
      })}
    </div>
  );
}
