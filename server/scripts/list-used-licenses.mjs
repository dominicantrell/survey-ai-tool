import { listLicenses } from '../lib/store.mjs';

const usedLicenses = listLicenses()
  .filter((license) => Array.isArray(license.boundDevices) && license.boundDevices.length > 0)
  .map((license) => ({
    licenseKey: license.licenseKey,
    status: license.status,
    expiresAt: license.expiresAt,
    maxDevices: license.maxDevices,
    boundDevices: license.boundDevices,
    createdAt: license.createdAt,
    updatedAt: license.updatedAt
  }));

console.log(JSON.stringify(usedLicenses, null, 2));
