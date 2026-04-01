import { addLicense, createLicenseRecord } from '../lib/store.mjs';

const expiresAt = process.argv[2] || null;
const maxDevicesArg = process.argv[3];
const remark = process.argv[4] || '';
const maxDevices = maxDevicesArg ? Number(maxDevicesArg) : null;

if (maxDevicesArg && (!Number.isInteger(maxDevices) || maxDevices <= 0)) {
  console.error('maxDevices 必须是正整数；如果不传则表示不限设备');
  process.exit(1);
}

const record = createLicenseRecord({
  expiresAt,
  maxDevices,
  remark
});

addLicense(record);

console.log(JSON.stringify(record, null, 2));
