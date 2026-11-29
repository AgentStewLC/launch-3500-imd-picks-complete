// Backups. Every BACKUP_INTERVAL_HOURS (default 24): a consistent copy of every SQLite DB under DATA_DIR (VACUUM INTO,
// safe while the services write), plus the indexer state and verified report archive, packed into
// BACKUP_DIR/imd-picks-<UTC time>.tar.gz. Archives older than BACKUP_KEEP_DAYS (default 14) are deleted.
// `--once` makes one backup and exits. Restore: docs/BACKEND.md "Restore".
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";

const DATA = process.env.DATA_DIR_ROOT ?? "/data";
const OUT = process.env.BACKUP_DIR ?? "/backups";
const keepDays = Number(process.env.BACKUP_KEEP_DAYS ?? 14);
const hours = Number(process.env.BACKUP_INTERVAL_HOURS ?? 24);

export function backupOnce() {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "imd-backup-"));
  const walk = (d) => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])) : [];
  let dbs = 0, files = 0;
  for (const f of walk(DATA)) {
    const rel = path.relative(DATA, f), dest = path.join(work, rel);
    if (/-(wal|shm)$/.test(f) || f.endsWith(".tmp")) continue;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (f.endsWith(".db")) { const db = new DatabaseSync(f, { readOnly: true }); db.exec(`VACUUM INTO '${dest.replace(/'/g, "''")}'`); db.close(); dbs++; }
    else { fs.copyFileSync(f, dest); files++; }
  }
  fs.mkdirSync(OUT, { recursive: true });
  const out = path.join(OUT, `imd-picks-${stamp}.tar.gz`);
  execFileSync("tar", ["-czf", out, "-C", work, "."]);
  fs.rmSync(work, { recursive: true, force: true });
  const cutoff = Date.now() - keepDays * 864e5;
  let pruned = 0;
  for (const f of fs.readdirSync(OUT)) if (/^imd-picks-.*\.tar\.gz$/.test(f) && fs.statSync(path.join(OUT, f)).mtimeMs < cutoff) { fs.rmSync(path.join(OUT, f)); pruned++; }
  console.log(new Date().toISOString(), `backup ok: ${out} (${dbs} databases, ${files} files, ${fs.statSync(out).size} bytes, ${pruned} old archives removed)`);
  return out;
}
const safe = () => { try { backupOnce(); } catch (e) { console.error(new Date().toISOString(), "backup FAILED:", e?.message ?? e); } };
if (process.argv.includes("--once")) { backupOnce(); }
else { safe(); setInterval(safe, hours * 3600e3); }
