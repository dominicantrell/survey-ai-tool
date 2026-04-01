import { findLicenseByKey, updateLicense } from '../lib/store.mjs';

const licenseKey = process.argv[2]?.trim();

if (!licenseKey) {
  console.error('请传入要解绑的卡密，例如：npm run license:unbind SBED-S859-ZT7M-HET4');
  process.exit(1);
}

const license = findLicenseByKey(licenseKey);

if (!license) {
  console.error(`未找到卡密：${licenseKey}`);
  process.exit(1);
}

const nextLicense = {
  ...license,
  boundDevices: [],
  updatedAt: new Date().toISOString()
};

updateLicense(nextLicense);

console.log(
  JSON.stringify(
    {
      message: '卡密解绑成功',
      licenseKey: nextLicense.licenseKey,
      boundDevices: nextLicense.boundDevices,
      updatedAt: nextLicense.updatedAt
    },
    null,
    2
  )
);
