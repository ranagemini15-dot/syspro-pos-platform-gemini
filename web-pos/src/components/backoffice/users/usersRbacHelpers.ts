import type { UserScopeInput } from '../../../lib/backofficeApi';

export interface DraftScopeRow extends UserScopeInput {
  tenant_name: string;
  entity_name: string;
  branch_name: string;
  outlet_name: string;
  role_name: string;
}

export type QuickCardFilter = 'all' | 'active' | 'inactive' | 'pin' | 'incomplete';

export interface UserKpiStats {
  total: number;
  activeCount: number;
  inactiveCount: number;
  pinCount: number;
  incompleteCount: number;
  roleCounts: Map<number, number>;
}

export function generateRandomPin(): string {
  const arr = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
    return String(100000 + (arr[0] % 900000));
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function getPasswordStrength(pw: string): { label: string; score: number; color: string } {
  if (!pw) return { label: '', score: 0, color: 'bg-slate-200 dark:bg-slate-700' };
  let score = 0;
  if (pw.length >= 4) score += 1;
  if (pw.length >= 8) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score += 1;
  if (score <= 1) return { label: 'Lemah', score: 1, color: 'bg-rose-500' };
  if (score <= 2) return { label: 'Cukup', score: 2, color: 'bg-amber-500' };
  if (score === 3) return { label: 'Baik', score: 3, color: 'bg-sky-500' };
  return { label: 'Kuat', score: 4, color: 'bg-emerald-500' };
}

export function scopeLevelBadgeClass(level: string | null | undefined): string {
  switch ((level ?? 'OUTLET').toUpperCase()) {
    case 'TENANT':
      return 'bg-purple-100 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300';
    case 'ENTITY':
      return 'bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300';
    case 'BRANCH':
      return 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300';
    default:
      return 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300';
  }
}

export function userTypeBadgeMeta(userType: string | null | undefined): {
  label: string;
  className: string;
} {
  switch ((userType ?? 'EMPLOYEE').toUpperCase()) {
    case 'OUTSOURCE':
      return {
        label: 'Outsource',
        className: 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300',
      };
    case 'SYSTEM':
      return {
        label: 'Sistem',
        className: 'bg-purple-100 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300',
      };
    default:
      return {
        label: 'Karyawan',
        className: 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300',
      };
  }
}