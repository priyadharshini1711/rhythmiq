/** Combines the backend into one file for pasting into the Apps Script editor (no clasp required). */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SCRIPT_DIR, SCRIPT_FILES } from '../backend/dev/fake-gas.mjs';

const out = join(process.cwd(), 'dist-backend');
mkdirSync(out, { recursive: true });
const code = SCRIPT_FILES.map((f) => `// ===== ${f} =====\n${readFileSync(join(SCRIPT_DIR, f), 'utf8')}`).join('\n\n');
writeFileSync(join(out, 'Code.gs'), code);
copyFileSync(join(SCRIPT_DIR, 'appsscript.json'), join(out, 'appsscript.json'));
console.log(`Wrote dist-backend/Code.gs (${Math.round(code.length / 1024)} KB) and appsscript.json`);
