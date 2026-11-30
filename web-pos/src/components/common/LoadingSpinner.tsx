import { Loader2 } from 'lucide-react';

interface LoadingSpinnerProps {
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  fullscreen?: boolean;
}

export function LoadingSpinner({ label = 'Memuat data...', size = 'md', fullscreen = false }: LoadingSpinnerProps) {
  const iconCls = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-8 w-8' : 'h-6 w-6';
  const body = (
    <div className="inline-flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400">
      <Loader2 className={`${iconCls} animate-spin text-indigo-600 dark:text-indigo-400`} />
      {label && <span className="text-xs font-medium">{label}</span>}
    </div>
  );

  if (fullscreen) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-900/30 dark:bg-slate-950/60 backdrop-blur-xs flex items-center justify-center">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-6 py-5 shadow-xl">
          {body}
        </div>
      </div>
    );
  }

  return <div className="flex items-center justify-center py-6">{body}</div>;
}
