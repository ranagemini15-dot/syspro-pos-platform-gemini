import { salesReportApi } from './backoffice/salesReportApi';
import { inventoryMasterApi } from './backoffice/inventoryMasterApi';
import { promoEventApi } from './backoffice/promoEventApi';
import { usersOrgRbacApi } from './backoffice/usersOrgRbacApi';
import { cfdSettingsDevApi } from './backoffice/cfdSettingsDevApi';
import { integrationApi } from './backoffice/integrationApi';
import { picApi } from './backoffice/picApi';
import { membershipApi } from './backoffice/membershipApi';

export * from './backoffice/salesReportApi';
export * from './backoffice/inventoryMasterApi';
export * from './backoffice/promoEventApi';
export * from './backoffice/usersOrgRbacApi';
export * from './backoffice/cfdSettingsDevApi';
export * from './backoffice/integrationApi';
export * from './backoffice/picApi';
export * from './backoffice/membershipApi';

export const backofficeApi = {
  ...salesReportApi,
  ...inventoryMasterApi,
  ...promoEventApi,
  ...usersOrgRbacApi,
  ...cfdSettingsDevApi,
  ...integrationApi,
  ...picApi,
  ...membershipApi,
};