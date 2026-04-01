import {
  DEFAULT_LICENSE_STATE,
  DEFAULT_SETTINGS,
  type AppSettings,
  type LicenseState,
  type PublicLicenseInfo
} from '../types';

const SETTINGS_KEY = 'survey_ai_helper_settings';
const LICENSE_KEY = 'survey_ai_helper_license';

export async function getSettings(): Promise<AppSettings> {
  const result = await chrome.storage.local.get(SETTINGS_KEY);
  return {
    ...DEFAULT_SETTINGS,
    ...(result[SETTINGS_KEY] as Partial<AppSettings> | undefined)
  };
}

export async function saveSettings(settings: AppSettings): Promise<AppSettings> {
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
  return settings;
}

export async function getLicenseState(): Promise<LicenseState> {
  const result = await chrome.storage.local.get(LICENSE_KEY);
  return {
    ...DEFAULT_LICENSE_STATE,
    ...(result[LICENSE_KEY] as Partial<LicenseState> | undefined)
  };
}

export async function saveLicenseState(licenseState: LicenseState): Promise<LicenseState> {
  await chrome.storage.local.set({ [LICENSE_KEY]: licenseState });
  return licenseState;
}

export function toPublicLicenseInfo(licenseState: LicenseState): PublicLicenseInfo {
  return {
    status: licenseState.status,
    licenseKeyMasked: licenseState.licenseKeyMasked,
    machineId: licenseState.machineId,
    activatedAt: licenseState.activatedAt,
    expiresAt: licenseState.expiresAt,
    lastValidatedAt: licenseState.lastValidatedAt
  };
}
