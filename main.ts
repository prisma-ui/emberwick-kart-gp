// main.ts — hand-in program for Emberwick Kart GP.
// Copies game/ and screenshots/ from this repository to the output
// directory (/output in the grader, MAKEFUN_OUTPUT_DIR elsewhere) and
// writes dossier.json with buildDossier from the kit's vendor library.

import { cpSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoDir = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// Competition caps for best-kart-racer-game-20261222-1600.
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyTree(name: string): void {
  const from = join(repoDir, name);
  const to = join(outputDir, name);
  if (!existsSync(from)) throw new Error(`missing ${name}/ in repository`);
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true });
}

function main(): void {
  mkdirSync(outputDir, { recursive: true });
  copyTree('game');
  copyTree('screenshots');
  const dossier = buildDossier(outputDir, CAPS);
  if (dossier.length > 1.5 * 1024 * 1024) {
    throw new Error(`dossier.json would be ${dossier.length} bytes, over the 1.5 MiB cap`);
  }
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(
    `Emberwick Kart GP handed in: game/ + screenshots/ copied to ${outputDir}, ` +
    `dossier.json written (${dossier.length} bytes).`,
  );
}

main();
