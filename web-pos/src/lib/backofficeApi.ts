import { salesReportApi } from './backoffice/salesReportApi';
import { inventoryMasterApi } from './backoffice/inventoryMasterApi';
import { promoEventApi } from './backoffice/promoEventApi';
import { usersOrgRbacApi } from './backoffice/usersOrgRbacApi';
import { cfdSettingsDevApi } from './backoffice/cfdSettingsDevApi';

export * from './backoffice/salesReportApi';
export * from './backoffice/inventoryMasterApi';
export * from './backoffice/promoEventApi';
export * from './backoffice/usersOrgRbacApi';
export * from './backoffice/cfdSettingsDevApi';

export const backofficeApi = {
  ...salesReportApi,
  ...inventoryMasterApi,
  ...promoEventApi,
  ...usersOrgRbacApi,
  ...cfdSettingsDevApi,
};