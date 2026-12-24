// Serves only the packaged local build. No Vite source or multiplayer endpoints.
import {Readable} from 'node:stream';
import {randomBytes, timingSafeEqual} from 'node:crypto';
import {isIPv4} from 'node:net';
import {createServer as http} from 'node:http';
import {createServer as https} from 'node:https';
import {readFileSync, createReadStream, readdirSync, statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {extname, join, relative, sep} from 'node:path';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const files = new Map();
function index(dir) {
  for (const item of readdirSync(dir, {withFileTypes:true})) {
    const path = join(dir, item.name);
    if (item.isDirectory()) index(path);
    if (item.isFile()) files.set('/'+relative(root,path).split(sep).join('/'), path);
  }
}
index(root);
const types = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css',
  '.wasm':'application/wasm', '.json':'application/json', '.png':'image/png',
  '.jpg':'image/jpeg', '.webp':'image/webp', '.svg':'image/svg+xml', '.woff2':'font/woff2',
  '.glb':'model/gltf-binary', '.ogg':'audio/ogg', '.m4a':'audio/mp4'
};
function serve(req,res) {
  if (authorization) {
    res.setHeader('Cache-Control','private, no-store');
    const auth = Buffer.from(req.headers.authorization || '');
    if (auth.length !== authorization.length || !timingSafeEqual(auth, authorization)) {
      return res.writeHead(401,{'WWW-Authenticate':'Basic realm="Tabletop preview"'}).end();
    }
  }
  let path;
  try { path = decodeURIComponent(req.url.split('?')[0]); } catch { res.writeHead(400).end(); return; }
  if (path === '/voice/india04.tar.gz' && ['GET','HEAD'].includes(req.method)) {
    const parts = [files.get('/voice/india04-0.bin'), files.get('/voice/india04-1.bin')];
    if (parts.some(part => !part)) return res.writeHead(404).end();
    res.setHeader('Content-Type','application/octet-stream');
    res.setHeader('Content-Length',parts.reduce((n,part)=>n+statSync(part).size,0));
    res.setHeader('Permissions-Policy','xr-spatial-tracking=(self), microphone=(self)');
    if (req.method === 'HEAD') return res.end();
    return Readable.from((async function* () {
      for (const part of parts) yield* createReadStream(part);
    })()).on('error',()=>res.destroy()).pipe(res);
  }
  const file = files.get(path === '/' ? '/index.html' : path);
  if (!file || !['GET','HEAD'].includes(req.method)) return res.writeHead(404).end();
  res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream');
  res.setHeader('Permissions-Policy','xr-spatial-tracking=(self), microphone=(self)');
  if (req.method==='HEAD') return res.end();
  createReadStream(file).on('error',()=>res.destroy()).pipe(res);
}

const [ip, cert, key] = process.argv.slice(2);
if (process.argv.length !== 2 && !(ip && cert && key)) throw Error('Provide LAN IP, trusted certificate and private key, or no arguments for USB.');
if (ip && (!isIPv4(ip) || ip === '0.0.0.0')) throw Error('Choose a specific LAN IPv4 address.');
const password = ip ? randomBytes(15).toString('base64url') : '';
const authorization = ip ? Buffer.from('Basic '+Buffer.from('ar:'+password).toString('base64')) : null;
const server = ip ? https({cert:readFileSync(cert),key:readFileSync(key)}, serve) : http(serve);
server.listen(4185,ip || '127.0.0.1',()=>console.log(ip ? 'https://'+ip+':4185 · user ar · password '+password : 'USB preview at http://127.0.0.1:4185 · leave open while testing'));
