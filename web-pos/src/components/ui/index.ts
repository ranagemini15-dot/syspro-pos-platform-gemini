// ============================================================================
// SYSPro POS UI Design System — Single Barrel Export (SSOT)
// Lihat dokumentasi: docs/01-architecture/ui-design-system-and-audit.md
// ============================================================================

export { AppIcon, APP_ICON_MAP, type AppIconName, type AppIconProps, type AppIconSize } from './AppIcon';
export {
  ActionIconButton,
  CrudButton,
  RowActionGroup,
  type ActionIconButtonProps,
  type ActionIconTone,
  type CrudButtonProps,
  type CrudButtonSize,
  type CrudButtonVariant,
  type RowActionGroupProps,
} from './CrudActions';
export { StatusBadge, type BadgeTone, type StatusBadgeProps } from './StatusBadge';
export { FeedbackAlert, type FeedbackAlertProps, type FeedbackTone } from './FeedbackAlert';
export { StatCard, StatCardGrid, type StatCardProps, type StatCardTone } from './StatCard';
export {
  ConfirmDialog,
  ModalDialog,
  type ConfirmDialogProps,
  type ModalDialogProps,
  type ModalSize,
} from './ModalDialog';
export {
  EmptyState,
  FilterToolbar,
  type EmptyStateProps,
  type FilterToolbarProps,
} from './FilterToolbar';

// Re-export komponen enterprise inti agar halaman cukup import dari satu pintu `components/ui`
export { DataGridTable } from '../common/DataGridTable';
export { GridToolbar } from '../common/GridToolbar';
export { FormActionBar } from '../common/FormActionBar';
export {
  EditModeBanner,
  editModeFormCardClass,
  editModeSubmitButtonClass,
} from '../common/EditModeBanner';
export { ExportButtons } from '../common/ExportButtons';
export { LoadingSpinner } from '../common/LoadingSpinner';
export { MoneyInput } from '../common/MoneyInput';
export { useDataGrid, type DataGridColumn, type SortDirection } from '../../hooks/useDataGrid';
