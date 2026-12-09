import { Copy, Eye, Pencil, Power, ToggleRight, Trash2 } from 'lucide-react';

export interface RowActionButtonsProps {
  /** Aksi Lihat / Detail (ikon Eye biru/indigo) */
  onView?: () => void;
  viewTitle?: string;

  /** Aksi Toggle Aktif / Nonaktif */
  onToggleActive?: () => void;
  isActive?: boolean;
  /** 'power' = Power (amber saat aktif, emerald saat nonaktif); 'switch' = ToggleRight (emerald) vs Power (amber) */
  toggleStyle?: 'power' | 'switch';
  activeTitle?: string;
  inactiveTitle?: string;

  /** Aksi Duplikat (ikon Copy slate) */
  onDuplicate?: () => void;
  duplicateTitle?: string;

  /** Aksi Edit (ikon Pencil indigo) */
  onEdit?: () => void;
  editTitle?: string;

  /** Aksi Hapus (ikon Trash2 merah/rose) */
  onDelete?: () => void;
  deleteTitle?: string;

  /** Nonaktifkan semua tombol saat mutasi berlangsung */
  disabled?: boolean;
  className?: string;
}

const BASE_BTN =
  'inline-flex items-center justify-center rounded-lg p-1.5 transition-colors disabled:opacity-40 disabled:pointer-events-none';

export function RowActionButtons({
  onView,
  viewTitle = 'Lihat Detail',
  onToggleActive,
  isActive = true,
  toggleStyle = 'switch',
  activeTitle = 'Nonaktifkan',
  inactiveTitle = 'Aktifkan',
  onDuplicate,
  duplicateTitle = 'Duplikat',
  onEdit,
  editTitle = 'Edit',
  onDelete,
  deleteTitle = 'Hapus',
  disabled = false,
  className = '',
}: RowActionButtonsProps) {
  const toggleLabel = isActive ? activeTitle : inactiveTitle;

  return (
    <div className={`inline-flex items-center justify-end gap-1 ${className}`.trim()}>
      {onView && (
        <button
          type="button"
          disabled={disabled}
          onClick={onView}
          title={viewTitle}
          aria-label={viewTitle}
          className={`${BASE_BTN} text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/60`}
        >
          <Eye className="h-4 w-4" />
        </button>
      )}

      {onToggleActive && (
        <button
          type="button"
          disabled={disabled}
          onClick={onToggleActive}
          title={toggleLabel}
          aria-label={toggleLabel}
          className={
            isActive
              ? `${BASE_BTN} text-amber-600 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/60`
              : `${BASE_BTN} text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/60`
          }
        >
          {toggleStyle === 'switch' && !isActive ? (
            <ToggleRight className="h-4 w-4" />
          ) : (
            <Power className="h-4 w-4" />
          )}
        </button>
      )}

      {onDuplicate && (
        <button
          type="button"
          disabled={disabled}
          onClick={onDuplicate}
          title={duplicateTitle}
          aria-label={duplicateTitle}
          className={`${BASE_BTN} text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800`}
        >
          <Copy className="h-4 w-4" />
        </button>
      )}

      {onEdit && (
        <button
          type="button"
          disabled={disabled}
          onClick={onEdit}
          title={editTitle}
          aria-label={editTitle}
          className={`${BASE_BTN} text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/60`}
        >
          <Pencil className="h-4 w-4" />
        </button>
      )}

      {onDelete && (
        <button
          type="button"
          disabled={disabled}
          onClick={onDelete}
          title={deleteTitle}
          aria-label={deleteTitle}
          className={`${BASE_BTN} text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/60`}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}