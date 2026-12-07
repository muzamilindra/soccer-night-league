// Night League hand-in: package the browser game and write the dossier the judge reads.
//
// The playable site is game/ (index.html and its ES modules); screenshots/ holds the four
// 1280x720 frames, the cover first by name. This program copies both next to the dossier under
// MAKEFUN_OUTPUT_DIR (default /output), then asks the vendored make.fun library to describe them.
// It is deterministic: the same tree produces byte-identical dossier.json on every run.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

// Node's process global: the gate runs this file with type stripping and no @types/node, so the
// small part of it used here is declared locally instead of imported.
declare const process: { env: Record<string, string | undefined>; exitCode?: number };

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const sourceGame = join(repoRoot, 'game');
const sourceShots = join(repoRoot, 'screenshots');

// The scorer's limits: text_max_bytes trims the dossier text; the others refuse an entry the
// scorer would refuse (four screenshots of at most 256 KiB, 993 entries and 48 MiB under game/,
// and no path longer than 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Mirror the entry's two public folders into the output directory. */
function stage(): void {
  mkdirSync(outputDir, { recursive: true });
  cpSync(sourceGame, join(outputDir, 'game'), { recursive: true });
  mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
  if (existsSync(sourceShots)) cpSync(sourceShots, join(outputDir, 'screenshots'), { recursive: true });
}

function handIn(): void {
  if (!existsSync(sourceGame)) {
    console.error(`no game/ beside main.ts (${sourceGame})`);
    process.exitCode = 1;
    return;
  }
  stage();
  const target = join(outputDir, 'dossier.json');
  try {
    const dossier = buildDossier(outputDir, caps);
    writeFileSync(target, dossier);
    console.log(`handed in ${target} (${dossier.byteLength} bytes)`);
  } catch (error) {
    if (!(error instanceof DossierError)) throw error;
    console.error(`cannot hand in ${outputDir}: ${error.message}`);
    process.exitCode = 1;
  }
}

handIn();
