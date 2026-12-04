import { boFetch } from './client';

export type MembershipBadgeColor = 'slate' | 'sky' | 'amber' | 'violet' | 'emerald' | 'rose' | 'indigo';

export interface MembershipRow {
  membership_id: number;
  tenant_id?: number | null;
  tier_code: string;
  membership_name: string;
  description?: string | null;
  min_points: number;
  min_spending: number;
  discount_percentage: number;
  cashback_percentage: number;
  spend_per_point: number;
  point_earned: number;
  point_value_rupiah: number;
  validity_days: number;
  auto_upgrade: boolean;
  tier_order: number;
  badge_color: MembershipBadgeColor | string;
  is_active: boolean;
  member_count: number;
}

export interface MembershipUpsertInput {
  membership_id?: number;
  tier_code?: string;
  membership_name: string;
  description?: string;
  min_points: number;
  min_spending: number;
  discount_percentage: number;
  cashback_percentage: number;
  spend_per_point: number;
  point_earned: number;
  point_value_rupiah: number;
  validity_days: number;
  auto_upgrade: boolean;
  tier_order: number;
  badge_color?: MembershipBadgeColor | string;
  is_active?: boolean;
}

export const membershipApi = {
  listMemberships: (onlyActive = false) =>
    boFetch<{ items: MembershipRow[]; count: number }>(
      `/api/v1/backoffice/memberships${onlyActive ? '?only_active=true' : ''}`,
    ),
  upsertMembership: (payload: MembershipUpsertInput) =>
    boFetch<MembershipRow>('/api/v1/backoffice/memberships', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  setMembershipStatus: (membershipId: number, isActive: boolean) =>
    boFetch<{ membership_id: number; is_active: boolean }>(
      `/api/v1/backoffice/memberships/${membershipId}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ is_active: isActive }),
      },
    ),
};
