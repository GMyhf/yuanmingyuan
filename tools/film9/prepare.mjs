import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { buildAnimalGeometry } from '../../src/sculpt/animals.js';
import { deserializeGeometry, serializeGeometry } from '../../src/core/cache.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const target = join(root, 'out/film9/input');
const readJSON = file => JSON.parse(readFileSync(join(here, file), 'utf8'));
const inputs = readJSON('inputs.json');
const { values: args } = parseArgs({ options: {
  download: { type: 'boolean' }, materials: { type: 'string' },
} });
if (Boolean(args.download) === Boolean(args.materials)) {
  throw Error('Choose --download or --materials <local materials directory>');
}
if (existsSync(target)) throw Error('Refusing to overwrite ' + target);
const stage = target + '.partial';
mkdirSync(stage, { recursive: true });

function check(key, data) {
  const { bytes, sha256 } = inputs[key];
  if (data.length !== bytes || createHash('sha256').update(data).digest('hex') !== sha256) {
    throw Error('Unexpected size or digest for ' + key);
  }
}

async function collect(key, load) {
  const dest = join(stage, key);
  if (existsSync(dest)) {
    const data = readFileSync(dest);
    check(key, data);
    return data;
  }
  const data = await load();
  check(key, data);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, data, { flag: 'wx' });
  console.log(key);
  return data;
}

async function material(key) {
  if (args.materials) return readFileSync(join(args.materials, key.slice('materials/'.length)));
  const { url } = inputs[key];
  if (!url.startsWith('https://dl.polyhaven.org/file/ph-assets/')) throw Error(key);
  const response = await fetch(url, {
    headers: { 'User-Agent': 'Yuanmingyuan-Film9/1.0 (https://github.com/GMyhf/yuanmingyuan)' },
    signal: AbortSignal.timeout(180000),
  });
  if (!response.ok) throw Error(url + ' HTTP ' + response.status);
  return Buffer.from(await response.arrayBuffer());
}

// Use only the four masters and the four lower LODs seen by the original camera.
// Never change the shared generated/ cache or run the full scene bake.
function animal(name) {
  const file = join(root, 'generated', 'animal-' + name + '-v4.bin');
  if (existsSync(file)) return readFileSync(file);
  const [, kind, variant, lod] = /^(deer|hound)([012]?)-l([012])$/.exec(name);
  return Buffer.from(serializeGeometry(buildAnimalGeometry(kind, Number(variant), Number(lod))));
}

// Reproduce the cycles-export vertex layout and the original instance matrices.
function placement() {
  const { camera, fov, instances } = readJSON('placement.json');
  const cache = new Map(), meshes = [], chunks = [];
  let bytes = 0;
  function pack(array) {
    const start = bytes;
    chunks.push(Buffer.from(array.buffer, array.byteOffset, array.byteLength));
    bytes += array.byteLength;
    return [start, array.length];
  }
  for (const [name, ...transform] of instances) {
    if (!cache.has(name)) {
      const raw = animal(name);
      cache.set(name, deserializeGeometry(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)));
    }
    const geo = cache.get(name);
    const position = geo.attributes.position;
    const vertices = new Float32Array(6 * position.count).fill(1);
    for (let i = 0; i < position.count; i++) {
      vertices.set(position.array.subarray(3 * i, 3 * i + 3), 6 * i);
    }
    meshes.push([pack(vertices), pack(new Uint32Array(geo.index.array)),
      pack(new Float32Array(transform)), 'fountainAnimal', null]);
  }
  return {
    bin: Buffer.concat(chunks),
    json: Buffer.from(JSON.stringify({ camera, fov, meshes, bytes, count: instances.length })),
  };
}

for (const key of Object.keys(inputs)) {
  if (key.startsWith('vendor/')) await collect(key, () => readFileSync(join(root, 'tools', basename(key))));
  if (key.startsWith('materials/')) await collect(key, () => material(key));
}
for (const kind of ['deer', 'hound0', 'hound1', 'hound2']) {
  await collect('generated/animal-' + kind + '-l0-v4.bin', () => animal(kind + '-l0'));
}
const layout = placement();
for (const ext of ['bin', 'json']) await collect('generated/9.' + ext, () => layout[ext]);
for (const key of Object.keys(inputs)) check(key, readFileSync(join(stage, key)));
const manifest = join(stage, 'manifest.json');
if (!existsSync(manifest)) writeFileSync(manifest, JSON.stringify(inputs, null, 2) + '\n', { flag: 'wx' });
if (JSON.stringify(JSON.parse(readFileSync(manifest, 'utf8'))) !== JSON.stringify(inputs)) {
  throw Error('Different manifest in ' + stage);
}
renameSync(stage, target);
console.log('Verified', Object.keys(inputs).length, 'inputs in', target);
