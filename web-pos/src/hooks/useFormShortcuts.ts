import { useEffect } from 'react';

export interface FormShortcutHandlers {
  onSave?: () => void;       // Ctrl+S
  onAdd?: () => void;        // F2
  onEdit?: () => void;       // F3
  onDelete?: () => void;     // F4
  onCancel?: () => void;     // Esc
  enabled?: boolean;
}

/**
 * Centralized keyboard shortcut hook per README §7 (Ctrl+S, F2, F3, F4, Esc)
 * enabling full keyboard-driven operation without a mouse.
 */
export function useFormShortcuts({
  onSave,
  onAdd,
  onEdit,
  onDelete,
  onCancel,
  enabled = true,
}: FormShortcutHandlers) {
  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (onSave) {
          e.preventDefault();
          onSave();
        }
        return;
      }

      if (e.key === 'F2' && onAdd) {
        e.preventDefault();
        onAdd();
        return;
      }
      if (e.key === 'F3' && onEdit) {
        e.preventDefault();
        onEdit();
        return;
      }
      if (e.key === 'F4' && onDelete) {
        e.preventDefault();
        onDelete();
        return;
      }
      if (e.key === 'Escape' && onCancel) {
        e.preventDefault();
        onCancel();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, onSave, onAdd, onEdit, onDelete, onCancel]);
}
