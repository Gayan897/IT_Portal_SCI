import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = { ...process.env };

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;

  for (const rawLine of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const separator = line.indexOf('=');
    if (separator < 1) continue;

    const key = line.slice(0, separator).trim();
    if (Object.prototype.hasOwnProperty.call(env, key)) continue;

    let value = line.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
}

function expandHome(value) {
  if (value === '~') return os.homedir();
  if (value.startsWith('~/') || value.startsWith('~\\')) {
    return path.join(os.homedir(), value.slice(2));
  }
  return value;
}

loadEnvFile(path.join(desktopDir, '.env.local'));

const cliPath = path.join(desktopDir, 'node_modules', '@tauri-apps', 'cli', 'tauri.js');
if (!fs.existsSync(cliPath)) {
  console.error('[desktop] Tauri CLI is not installed. Run "npm install" inside the desktop folder first.');
  process.exit(1);
}

const args = ['build', ...process.argv.slice(2)];

// Sign updater artifacts when a private key is available (env or local key file).
// Without a key the installer still builds, just without updater artifacts.
const configuredKeyPath = env.TAURI_SIGNING_PRIVATE_KEY_PATH
  ? expandHome(env.TAURI_SIGNING_PRIVATE_KEY_PATH)
  : path.join(os.homedir(), '.tauri', 'sci-itsm-desktop.key');

if (!env.TAURI_SIGNING_PRIVATE_KEY && fs.existsSync(configuredKeyPath)) {
  env.TAURI_SIGNING_PRIVATE_KEY = fs.readFileSync(configuredKeyPath, 'utf8').trim();
  console.log(`[desktop] Using updater signing key from ${configuredKeyPath}`);
}

if (env.TAURI_SIGNING_PRIVATE_KEY) {
  if (env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD === undefined) {
    env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD = '';
  }
  args.push('--config', JSON.stringify({ bundle: { createUpdaterArtifacts: true } }));
} else {
  console.warn(
    '[desktop] No updater signing key found. The installer will be built without updater artifacts.',
  );
}

const result = spawnSync(process.execPath, [cliPath, ...args], {
  cwd: desktopDir,
  env,
  stdio: 'inherit',
});

if (result.error) {
  console.error('[desktop] Failed to start Tauri CLI:', result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
