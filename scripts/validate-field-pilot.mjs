import fs from 'node:fs/promises';

const evidencePath = process.argv[2];
if (!evidencePath) {
  throw new Error('Usage: npm run field:verify -- path/to/field-pilot-evidence.json');
}

const evidence = JSON.parse(await fs.readFile(evidencePath, 'utf8'));
const requiredTests = ['login', 'camera', 'offlineCapture', 'syncAfterReconnect', 'wssvFallback', 'publicReport'];

if (typeof evidence.pilotId !== 'string' || !evidence.pilotId.trim()) {
  throw new Error('pilotId is required.');
}
if (!Array.isArray(evidence.devices) || evidence.devices.length < 3) {
  throw new Error('At least three physical Android devices are required.');
}
for (const device of evidence.devices) {
  if (device?.platform !== 'android' || !device.id || !device.osVersion || !device.appVersion) {
    throw new Error('Each device requires id, platform=android, osVersion and appVersion.');
  }
  for (const test of requiredTests) {
    if (device.tests?.[test] !== true) {
      throw new Error(`Device ${device.id} did not pass ${test}.`);
    }
  }
}
if (!evidence.training?.trainer || !evidence.training?.completedAt || evidence.training.attendees < 1) {
  throw new Error('Training evidence requires trainer, attendees and completedAt.');
}

console.log(`Field pilot ${evidence.pilotId} is complete for ${evidence.devices.length} devices.`);
