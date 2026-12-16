import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = 'c:\\Users\\Palash\\Downloads\\Chess\\prototype\\sculta';
const SCRIPTS_DIR = path.join(ROOT, 'scripts');
const EXPORTS_DIR = path.join(ROOT, 'exports');
fs.mkdirSync(EXPORTS_DIR, { recursive: true });

class McpClient {
  constructor() {
    this.proc = spawn('npx.cmd', ['-y', '-p', 'sculta-3d@0.4.7', 'sculta-mcp'], {
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: true,
    });
    this.nextId = 1;
    this.pending = new Map();
    let buf = '';
    this.proc.stdout.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      let nl;
      while ((nl = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        const msg = JSON.parse(line);
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve, reject } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) reject(new Error(msg.error.message));
          else resolve(msg.result);
        }
      }
    });
  }
  call(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }
  tool(name, args) {
    return this.call('tools/call', { name, arguments: args });
  }
  close() {
    this.proc.stdin.end();
    this.proc.kill();
  }
}

const ASSETS = [
  { name: 'gothic_arch', parts: ['arch_stone', 'keystone_gold'], decimateParts: ['arch_stone'], ratio: 0.5 },
  { name: 'cathedral_pillar', parts: ['pillar_stone', 'pillar_gold'], decimateParts: ['pillar_stone'], ratio: 0.45 },
  { name: 'royal_brazier', parts: ['brazier_iron', 'brazier_gold'], decimateParts: ['brazier_iron', 'brazier_gold'], ratio: 0.5 },
  { name: 'rose_window', parts: ['rose_stone', 'rose_glass'], decimateParts: ['rose_stone'], ratio: 0.5 },
];

async function main() {
  const mcp = new McpClient();
  const report = [];
  try {
    await mcp.call('initialize', {});

    for (const asset of ASSETS) {
      await mcp.tool('tx', { action: 'reset' });
      const code = fs.readFileSync(path.join(SCRIPTS_DIR, `${asset.name}.sculta`), 'utf8');

      const t0 = performance.now();
      const evalRes = await mcp.tool('eval', { strict: true, code });
      const evalMs = Number((performance.now() - t0).toFixed(2));
      const evalText = evalRes.content?.[0]?.text || '';
      if (evalText.startsWith('ERR:')) {
        throw new Error(`${asset.name} eval failed: ${evalText}`);
      }

      const highGlb = path.join(EXPORTS_DIR, `${asset.name}_high.glb`);
      const highPng = path.join(EXPORTS_DIR, `${asset.name}_preview.png`);
      const highSvg = path.join(EXPORTS_DIR, `${asset.name}_blueprint.svg`);

      const tExp0 = performance.now();
      const expHigh = await mcp.tool('export', {
        scene: true,
        view: 'quad',
        size: 512,
        paths: [highGlb, highPng, highSvg],
      });
      const exportHighMs = Number((performance.now() - tExp0).toFixed(2));

      // Create optimized LOD variant via decimate()
      const decCode = asset.decimateParts.map((p) => `${p} = ${p} | decimate(ratio=${asset.ratio})`).join('\n');
      const tOpt0 = performance.now();
      const decRes = await mcp.tool('eval', { strict: true, code: decCode });
      const optEvalMs = Number((performance.now() - tOpt0).toFixed(2));
      const decText = decRes.content?.[0]?.text || '';

      const optGlb = path.join(EXPORTS_DIR, `${asset.name}_opt.glb`);
      const tExpOpt0 = performance.now();
      await mcp.tool('export', { scene: true, paths: [optGlb] });
      const exportOptMs = Number((performance.now() - tExpOpt0).toFixed(2));

      report.push({
        asset: asset.name,
        evalMs,
        exportHighMs,
        optEvalMs,
        exportOptMs,
        highGlbBytes: fs.statSync(highGlb).size,
        optGlbBytes: fs.statSync(optGlb).size,
        evalText,
        decText,
        expText: expHigh.content?.filter((c) => c.type === 'text').map((c) => c.text).join('\n'),
      });
    }

    fs.writeFileSync(path.join(ROOT, 'asset-metrics.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
  } finally {
    mcp.close();
  }
}
main().catch((err) => { console.error(err); process.exit(1); });
