import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Barcode,
  Boxes,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  HelpCircle,
  Inbox,
  Info,
  Layers,
  Loader2,
  Lock,
  Package,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings,
  Shield,
  ShoppingCart,
  Sliders,
  Sparkles,
  Tag,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Truck,
  Unlock,
  Upload,
  UserCheck,
  Users,
  Wallet,
  Warehouse,
  X,
  XCircle,
  type LucideIcon,
} from 'lucide-react';

/**
 * Single Source of Truth (SSOT) untuk seluruh ikon semantik SYSPro POS.
 * Menghilangkan inkonsistensi ikon lintas modul (mis. Pencil vs Edit3, Power vs Toggle).
 */
export const APP_ICON_MAP = {
  // CRUD & Navigasi Aksi
  add: Plus,
  edit: Pencil,
  delete: Trash2,
  save: Save,
  cancel: X,
  close: X,
  back: ArrowLeft,
  next: ArrowRight,
  check: Check,
  loading: Loader2,

  // Aksi Baris & Utilitas Grid
  view: Eye,
  duplicate: Copy,
  print: Printer,
  barcode: Barcode,
  refresh: RefreshCw,
  reset: RotateCcw,
  search: Search,
  filter: Filter,
  export: Download,
  exportExcel: FileSpreadsheet,
  exportPdf: FileText,
  upload: Upload,
  help: HelpCircle,
  sliders: Sliders,
  sparkles: Sparkles,
  chevronDown: ChevronDown,
  chevronRight: ChevronRight,

  // Status, Kunci & Umpan Balik
  active: ToggleRight,
  inactive: ToggleLeft,
  lock: Lock,
  unlock: Unlock,
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
  empty: Inbox,
  clock: Clock,

  // Domain Bisnis SYSPro POS
  product: Package,
  fsn: Activity,
  classification: Layers,
  pos: ShoppingCart,
  inventory: Boxes,
  warehouse: Warehouse,
  scm: Truck,
  promo: Tag,
  event: Calendar,
  pic: Users,
  report: BarChart3,
  finance: Wallet,
  customer: UserCheck,
  supplier: Building2,
  user: Shield,
  settings: Settings,
} as const satisfies Record<string, LucideIcon>;

export type AppIconName = keyof typeof APP_ICON_MAP;
export type AppIconSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const SIZE_CLASS: Record<AppIconSize, string> = {
  xs: 'h-3 w-3',
  sm: 'h-3.5 w-3.5',
  md: 'h-4 w-4',
  lg: 'h-5 w-5',
  xl: 'h-6 w-6',
};

export interface AppIconProps {
  name: AppIconName;
  size?: AppIconSize;
  spin?: boolean;
  className?: string;
}

export function AppIcon({ name, size = 'sm', spin = false, className = '' }: AppIconProps) {
  const Icon = APP_ICON_MAP[name];
  return (
    <Icon
      aria-hidden="true"
      className={`${SIZE_CLASS[size]} shrink-0 ${spin ? 'animate-spin' : ''} ${className}`.trim()}
    />
  );
}
