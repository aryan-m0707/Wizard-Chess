import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DIR = 'c:\\Users\\Palash\\Downloads\\Chess\\public\\assets\\models\\chess';
const IMAGE_NAMES = {
  w: {
    lambert3SG_normal: 'white_normal.jpg',
    WhiteMarbleAlbedo: 'white_albedo.jpg',
  },
  b: {
    lambert2SG_normal: 'black_normal.jpg',
    BlackObsidianAlbedo: 'black_albedo.jpg',
  },
};

function pad4(buf, byte) {
  const rem = buf.length % 4;
  return rem === 0 ? buf : Buffer.concat([buf, Buffer.alloc(4 - rem, byte)]);
}

let beforeTotal = 0;
let afterTotal = 0;
const extracted = new Map();

const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.glb')).sort();
for (const file of files) {
  const side = file.startsWith('w_') ? 'w' : 'b';
  const fullPath = path.join(DIR, file);
  const orig = fs.readFileSync(fullPath);
  beforeTotal += orig.length;

  const magic = orig.readUInt32LE(0);
  const version = orig.readUInt32LE(4);
  if (magic !== 0x46546c67 || version !== 2) throw new Error(`Invalid GLB: ${file}`);

  const jsonLen = orig.readUInt32LE(12);
  const jsonType = orig.readUInt32LE(16);
  if (jsonType !== 0x4e4f534a) throw new Error(`Expected JSON chunk in ${file}`);
  const gltf = JSON.parse(orig.subarray(20, 20 + jsonLen).toString('utf8'));

  const binHeaderOffset = 20 + jsonLen;
  const binLen = orig.readUInt32LE(binHeaderOffset);
  const binType = orig.readUInt32LE(binHeaderOffset + 4);
  if (binType !== 0x004e4942) throw new Error(`Expected BIN chunk in ${file}`);
  const binData = orig.subarray(binHeaderOffset + 8, binHeaderOffset + 8 + binLen);

  // Skip if already externalized
  if ((gltf.images || []).every((im) => typeof im.uri === 'string')) {
    afterTotal += orig.length;
    console.log(`skip (already externalized): ${file}`);
    continue;
  }

  const droppedBvs = new Set();
  for (const img of gltf.images || []) {
    const outName = IMAGE_NAMES[side][img.name];
    if (!outName) throw new Error(`Unexpected image '${img.name}' in ${file}`);
    const bv = gltf.bufferViews[img.bufferView];
    const slice = binData.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
    const hash = crypto.createHash('sha256').update(slice).digest('hex');

    if (extracted.has(outName)) {
      if (extracted.get(outName) !== hash) {
        throw new Error(`Hash mismatch for ${outName} in ${file}`);
      }
    } else {
      fs.writeFileSync(path.join(DIR, outName), slice);
      extracted.set(outName, hash);
      afterTotal += slice.length;
    }

    droppedBvs.add(img.bufferView);
    delete img.bufferView;
    delete img.mimeType;
    img.uri = outName;
  }

  // Rebuild BIN chunk and remap remaining bufferView indices
  const oldToNewBv = new Map();
  const newBvs = [];
  const binParts = [];
  let offset = 0;

  for (let i = 0; i < gltf.bufferViews.length; i++) {
    if (droppedBvs.has(i)) continue;
    const bv = gltf.bufferViews[i];
    const slice = binData.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
    const padLen = (4 - (offset % 4)) % 4;
    if (padLen) {
      binParts.push(Buffer.alloc(padLen, 0));
      offset += padLen;
    }
    const newBv = { ...bv, byteOffset: offset };
    oldToNewBv.set(i, newBvs.length);
    newBvs.push(newBv);
    binParts.push(slice);
    offset += slice.length;
  }

  const newBin = pad4(Buffer.concat(binParts), 0x00);
  gltf.bufferViews = newBvs;
  gltf.buffers = [{ byteLength: newBin.length }];

  for (const acc of gltf.accessors || []) {
    if (acc.bufferView !== undefined) acc.bufferView = oldToNewBv.get(acc.bufferView);
    if (acc.sparse?.indices?.bufferView !== undefined) {
      acc.sparse.indices.bufferView = oldToNewBv.get(acc.sparse.indices.bufferView);
    }
    if (acc.sparse?.values?.bufferView !== undefined) {
      acc.sparse.values.bufferView = oldToNewBv.get(acc.sparse.values.bufferView);
    }
  }

  const jsonBuf = pad4(Buffer.from(JSON.stringify(gltf), 'utf8'), 0x20);
  const totalLen = 12 + 8 + jsonBuf.length + 8 + newBin.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jsonChunkHdr = Buffer.alloc(8);
  jsonChunkHdr.writeUInt32LE(jsonBuf.length, 0);
  jsonChunkHdr.writeUInt32LE(0x4e4f534a, 4);

  const binChunkHdr = Buffer.alloc(8);
  binChunkHdr.writeUInt32LE(newBin.length, 0);
  binChunkHdr.writeUInt32LE(0x004e4942, 4);

  const outGlb = Buffer.concat([header, jsonChunkHdr, jsonBuf, binChunkHdr, newBin]);
  fs.writeFileSync(fullPath, outGlb);
  afterTotal += outGlb.length;
  console.log(`${file.padEnd(10)} ${(orig.length / 1024).toFixed(1).padStart(7)} KB -> ${(outGlb.length / 1024).toFixed(1).padStart(6)} KB`);
}

console.log(`Shared JPEGs extracted: ${[...extracted.keys()].join(', ')}`);
console.log(`TOTAL: ${(beforeTotal / 1048576).toFixed(2)} MB -> ${(afterTotal / 1048576).toFixed(2)} MB (saved ${((beforeTotal - afterTotal) / 1048576).toFixed(2)} MB)`);
