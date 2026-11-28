// main.ts - hands Upfall Isles in. The game is this repository's game/ folder: plain static
// files a desktop browser loads with no build step and no network request. This program
// copies game/ and screenshots/ beside this file to the output directory (/output in the
// grader, MAKEFUN_OUTPUT_DIR outside it) and writes dossier.json with the kit's library, so
// the judge reads one summary of the game's source and screenshots.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outputDir, { recursive: true });
cpSync(join(here, 'game'), join(outputDir, 'game'), { recursive: true });

const shotsDir = join(here, 'screenshots');
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
if (existsSync(shotsDir)) {
  cpSync(shotsDir, join(outputDir, 'screenshots'), { recursive: true });
}

// The limits the scorer's gate runs with: the dossier's source text is capped at 160 KiB and
// the screenshots must fit 4 images of 256 KiB each.
const dossier = buildDossier(outputDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});

writeFileSync(join(outputDir, 'dossier.json'), dossier);
