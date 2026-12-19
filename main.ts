// Emberwing Dawn Patrol, handed in: copy the static game and its screenshots
// to the output directory and write the dossier the judge reads, using the
// vendored make.fun library. Runs under Node 22+ with no dependencies.
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const destination = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Clear the contents, never the directory itself: the grader mounts it.
mkdirSync(destination, { recursive: true });
for (const entry of readdirSync(destination)) {
  rmSync(join(destination, entry), { recursive: true, force: true });
}

cpSync(join(root, 'game'), join(destination, 'game'), { recursive: true });
if (existsSync(join(root, 'screenshots'))) {
  cpSync(join(root, 'screenshots'), join(destination, 'screenshots'), { recursive: true });
}

// The caps this competition grades under; only text_max_bytes shapes the
// dossier, the rest refuse an entry the scorer would refuse anyway.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(destination, caps);
  writeFileSync(join(destination, 'dossier.json'), dossier);
  console.log(`Emberwing Dawn Patrol handed in: dossier.json is ${dossier.length} bytes.`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
