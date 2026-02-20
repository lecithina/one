/**
 * Plans - refinio.api integration
 *
 * Exposes settings operations via PlanRegistry for remote orchestration.
 */

export {
  SettingsPlan,
  SettingsPlanMetadata,
  type GetSectionRequest,
  type UpdateSectionRequest,
  type UpdateFieldRequest,
  type ResetSectionRequest,
  type GetAllResponse,
  type GetSectionResponse,
  type UpdateResponse,
  type ListModulesResponse,
  type ModuleSchemaResponse,
} from './SettingsPlan.js';

export {
  SettingsModule,
  createSettingsModule,
  registerSettingsPlan,
  type Module,
} from './SettingsModule.js';
