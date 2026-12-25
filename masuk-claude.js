// Membuka proses masuk resmi dari Anthropic. Aplikasi ini tidak pernah melihat kata sandi atau token Anda.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const exe = process.platform === 'win32' ? 'claude.exe' : 'claude';
const calon = [`${process.platform}-${process.arch}`, `${process.platform}-${process.arch}-musl`].flatMap((p) => {
  try { return [path.join(path.dirname(require.resolve(`@anthropic-ai/claude-agent-sdk-${p}/package.json`)), exe)]; } catch { return []; }
}).filter((f) => fs.existsSync(f));

if (!calon.length) {
  console.error('Komponen Claude belum terpasang. Jalankan MULAI.bat (atau "npm install") sekali dulu.');
  process.exit(1);
}
const jalan = (...a) => {
  for (const f of calon) { const r = spawnSync(f, a, { stdio: 'inherit' }); if (!r.error) return r.status; }
  return 1;
};
process.exitCode = process.argv.includes('--token') ? jalan('setup-token') : jalan('auth', 'login', '--claudeai');
if (!process.argv.includes('--token')) jalan('auth', 'status', '--text');
