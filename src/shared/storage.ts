import { DEFAULT_SETTINGS, type AppSettings } from '../types';

const SETTINGS_KEY = 'survey_ai_helper_settings';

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
