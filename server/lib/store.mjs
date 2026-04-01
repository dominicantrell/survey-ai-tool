import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const dataDir = path.resolve(process.cwd(), 'server/data');
const storePath = path.join(dataDir, 'licenses.json');

export function ensureStore() {
  fs.mkdirSync(dataDir, { recursive: true });
  if (!fs.existsSync(storePath)) {
    fs.writeFileSync(
      storePath,
      JSON.stringify({
        licenses: [],
        meta: {
          createdAt: new Date().toISOString()
        }
      }, null, 2) + '\n',
      'utf8'
    );
  }

  return storePath;
}

export function readStore() {
  ensureStore();
  const raw = fs.readFileSync(storePath, 'utf8');
  const parsed = JSON.parse(raw);

  return {
    licenses: Array.isArray(parsed.licenses) ? parsed.licenses : [],
    meta: typeof parsed.meta === 'object' && parsed.meta ? parsed.meta : {}
  };
}

export function writeStore(data) {
  ensureStore();
  fs.writeFileSync(storePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

export function createLicenseRecord({
  expiresAt,
  maxDevices = null,
  remark = ''
} = {}) {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    licenseKey: generateLicenseKey(),
    status: 'active',
    expiresAt: expiresAt || null,
    maxDevices,
    boundDevices: [],
    remark,
    createdAt: now,
    updatedAt: now
  };
}

export function addLicense(record) {
  const store = readStore();
  store.licenses.unshift(record);
  store.meta.updatedAt = new Date().toISOString();
  writeStore(store);
  return record;
}

export function findLicenseByKey(licenseKey) {
  const store = readStore();
  return store.licenses.find((item) => item.licenseKey === licenseKey) || null;
}

export function updateLicense(updatedLicense) {
  const store = readStore();
  store.licenses = store.licenses.map((item) =>
    item.id === updatedLicense.id ? updatedLicense : item
  );
  store.meta.updatedAt = new Date().toISOString();
  writeStore(store);
  return updatedLicense;
}

export function listLicenses() {
  return readStore().licenses;
}

function generateLicenseKey() {
  const groups = Array.from({ length: 4 }, () => randomSegment(4));
  return groups.join('-');
}

function randomSegment(length) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let value = '';
  for (let index = 0; index < length; index += 1) {
    value += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return value;
}
