import { readFileSync } from 'fs';
import { createRequire } from 'module';
import path from 'path';

// The SWU-PGN conformance suite ships inside the SDK package (`@swupgn/format/vectors/*`), so
// the tests read the same files the server's own tests do and the repo carries no copy.
const manifestPath = createRequire(import.meta.url).resolve('@swupgn/format/vectors/manifest.json');
const dir = path.dirname(manifestPath);

export interface PositiveVector { name: string; profiles: string[] }
export interface NegativeVector { file: string; code: string; line: number }

export const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { vectors: PositiveVector[]; negative: NegativeVector[] };

/** The text of a file of the suite, by its path under `vectors/`. */
export const vectorText = (file: string): string => readFileSync(path.join(dir, file), 'utf8');

/** Every positive file of the suite: `<name>.<profile>`. */
export const positiveFiles: string[] = manifest.vectors.flatMap((v) => v.profiles.map((p) => `${v.name}.${p}`));
