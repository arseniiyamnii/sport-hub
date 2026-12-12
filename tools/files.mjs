import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, appFiles } from './lib.mjs';

writeFileSync(join(ROOT, 'files.json'), JSON.stringify(appFiles(), null, 1) + '\n');
console.log('files.json обновлён');
