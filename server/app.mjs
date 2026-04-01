import express from 'express';
import {
  ensureStore,
  findLicenseByKey,
  updateLicense
} from './lib/store.mjs';

const app = express();
const port = Number(process.env.PORT || 8787);

ensureStore();

app.use(express.json());

app.get('/health', (_request, response) => {
  response.json({
    ok: true,
    service: 'survey-ai-helper-license-server',
    now: new Date().toISOString()
  });
});

app.post('/api/licenses/activate', (request, response) => {
  const { licenseKey, machineId } = request.body ?? {};

  if (!licenseKey || !machineId) {
    response.status(400).json({
      message: 'licenseKey 和 machineId 不能为空'
    });
    return;
  }

  const license = findLicenseByKey(String(licenseKey).trim());
  if (!license) {
    response.status(404).json({
      message: '卡密不存在'
    });
    return;
  }

  if (license.status !== 'active') {
    response.status(403).json({
      message: '卡密已被禁用'
    });
    return;
  }

  if (license.expiresAt && new Date(license.expiresAt).getTime() <= Date.now()) {
    response.status(403).json({
      message: '卡密已过期'
    });
    return;
  }

  const normalizedMachineId = String(machineId).trim();
  const boundDevices = Array.isArray(license.boundDevices) ? license.boundDevices : [];
  const alreadyBound = boundDevices.includes(normalizedMachineId);
  const hasDeviceLimit = Number.isInteger(license.maxDevices) && license.maxDevices > 0;
  const maxDevices = hasDeviceLimit ? license.maxDevices : null;

  if (!alreadyBound && maxDevices !== null && boundDevices.length >= maxDevices) {
    response.status(403).json({
      message: '该卡密已绑定其他设备'
    });
    return;
  }

  const nextLicense = alreadyBound
    ? {
        ...license,
        updatedAt: new Date().toISOString()
      }
    : {
        ...license,
        boundDevices: [...boundDevices, normalizedMachineId],
        updatedAt: new Date().toISOString()
      };

  updateLicense(nextLicense);

  response.json({
    valid: true,
    activated: true,
    expiresAt: nextLicense.expiresAt,
    message: alreadyBound ? '卡密已在当前设备激活' : '激活成功'
  });
});

app.listen(port, () => {
  console.log(`License server listening on http://0.0.0.0:${port}`);
});
