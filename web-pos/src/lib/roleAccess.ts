/**
 * Strict numeric role_id authorization helpers per README §3 (Role Isolation).
 * Never rely on role_name string matching for access control.
 */
export const ROLE_ID_ADMIN = 1;
export const ROLE_ID_CASHIER = 2;
export const ROLE_ID_SUPPLIER = 10;
export const ROLE_ID_DEVELOPER = 99;

export function getNumericRoleId(roleId: number | null | undefined): number {
  return typeof roleId === 'number' && Number.isFinite(roleId) ? roleId : 0;
}

/**
 * Resolves the effective numeric role_id from user profile, role object, or primary scope
 * (mirrors frmMDI.vb: ModMain.sRoleID / ModClass.UserRoleID without ever hardcoding 99).
 */
export function resolveSessionRoleId(
  userRoleId?: number | null,
  roleObjId?: number | null,
  scopes?: Array<{ role_id?: number | null }>,
): number {
  const fromUser = getNumericRoleId(userRoleId);
  if (fromUser > 0) return fromUser;
  const fromRole = getNumericRoleId(roleObjId);
  if (fromRole > 0) return fromRole;
  if (Array.isArray(scopes)) {
    for (const sc of scopes) {
      const fromScope = getNumericRoleId(sc?.role_id);
      if (fromScope > 0) return fromScope;
    }
  }
  return 0;
}

export function isDeveloperRole(roleId: number | null | undefined): boolean {
  return getNumericRoleId(roleId) === ROLE_ID_DEVELOPER;
}

export function isAdministratorRole(roleId: number | null | undefined): boolean {
  return getNumericRoleId(roleId) === ROLE_ID_ADMIN;
}

export function isAdminOrDeveloperRole(roleId: number | null | undefined): boolean {
  const id = getNumericRoleId(roleId);
  return id === ROLE_ID_DEVELOPER || id === ROLE_ID_ADMIN;
}

export function isSupplierRole(roleId: number | null | undefined): boolean {
  return getNumericRoleId(roleId) === ROLE_ID_SUPPLIER;
}

import type { RoleAccessMode, RoleDefaultLanding, UserRole } from '../types/pos';

export function isCashierOnlyRole(roleId: number | null | undefined): boolean {
  const id = getNumericRoleId(roleId);
  return id === ROLE_ID_CASHIER || (id !== ROLE_ID_DEVELOPER && id !== ROLE_ID_ADMIN);
}

/**
 * Normalizes a role's portal access_mode ('BOTH' | 'BACKOFFICE_ONLY' | 'CASHIER_ONLY').
 * Admin (1) and Developer (99) always retain Backoffice access; Cashier (2) defaults to CASHIER_ONLY if unset.
 */
export function resolveRoleAccessMode(
  roleId: number | null | undefined,
  role?: Pick<UserRole, 'access_mode'> | null,
  menusCount = 0,
): RoleAccessMode {
  const id = getNumericRoleId(roleId);
  const raw = role?.access_mode;

  if (id === ROLE_ID_SUPPLIER) {
    return 'SUPPLIER_ONLY';
  }
  if (id === ROLE_ID_ADMIN || id === ROLE_ID_DEVELOPER) {
    return raw === 'BACKOFFICE_ONLY' ? 'BACKOFFICE_ONLY' : 'BOTH';
  }
  if (raw === 'BOTH' || raw === 'BACKOFFICE_ONLY' || raw === 'CASHIER_ONLY') {
    return raw;
  }
  if (id === ROLE_ID_CASHIER) {
    return 'CASHIER_ONLY';
  }
  // Custom non-admin roles (e.g. Supervisor Toko, Gudang) with menu rows default to BOTH
  return menusCount > 0 || id > 2 ? 'BOTH' : 'CASHIER_ONLY';
}

export function canRoleAccessBackoffice(
  roleId: number | null | undefined,
  role?: Pick<UserRole, 'access_mode'> | null,
  menusCount = 0,
): boolean {
  const mode = resolveRoleAccessMode(roleId, role, menusCount);
  return mode === 'BOTH' || mode === 'BACKOFFICE_ONLY';
}

export function canRoleAccessCashier(
  roleId: number | null | undefined,
  role?: Pick<UserRole, 'access_mode'> | null,
  menusCount = 0,
): boolean {
  const mode = resolveRoleAccessMode(roleId, role, menusCount);
  return mode === 'BOTH' || mode === 'CASHIER_ONLY';
}

export function resolvePostLoginRoute(
  roleId: number | null | undefined,
  role?: Pick<UserRole, 'access_mode' | 'default_landing'> | null,
  menusCount = 0,
): '/pos' | '/backoffice' | '/supplier' {
  const mode = resolveRoleAccessMode(roleId, role, menusCount);
  if (mode === 'SUPPLIER_ONLY') return '/supplier';
  if (mode === 'BACKOFFICE_ONLY') return '/backoffice';
  if (mode === 'CASHIER_ONLY') return '/pos';
  const landing: RoleDefaultLanding = role?.default_landing === 'BACKOFFICE' ? 'BACKOFFICE' : 'POS';
  return landing === 'BACKOFFICE' ? '/backoffice' : '/pos';
}
