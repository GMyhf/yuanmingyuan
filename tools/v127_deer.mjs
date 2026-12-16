import { writeFileSync } from 'node:fs';
import { buildAnimalGeometry } from '../src/sculpt/animals.js';
import { serializeGeometry } from '../src/core/cache.js';
const deer = buildAnimalGeometry('deer', 0, 0, 1, false);
writeFileSync('out/v127/code/stag.bin', Buffer.from(serializeGeometry(deer)));
