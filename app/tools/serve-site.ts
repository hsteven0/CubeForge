// Shows the finished website the way GitHub Pages does: in the folder /CubeForge/, with its cache times and its 404s. Nothing is online.
// Usage: node tools/serve-site.ts [folder] [port]
import { existsSync, readFileSync, statSync } from 'node:fs'; import { createServer, type Server } from 'node:http'; import { extname, join, normalize } from 'node:path'; import { pathToFileURL } from 'node:url';
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.tbl': 'application/octet-stream' };
export interface Site { url: string; asked: string[]; /** Which folder is online now. */ folder: string; /** Bytes per second, or 0 for as fast as possible. */ speed: number; /** Says what to do with a path: nothing special, a 404, or stop in the middle. */ trouble: (path: string) => '404' | 'cut' | null; close: () => void }
export async function serveSite(folder: string, port: number): Promise<Site> {
  const site: Site = { url: `http://localhost:${port}/CubeForge/`, asked: [], folder, speed: 0, trouble: () => null, close: () => server.close() };
  const server: Server = createServer(async (request, reply) => {
    const path = decodeURIComponent(new URL(request.url!, 'http://x').pathname); site.asked.push(path);
    if (path === '/CubeForge') return reply.writeHead(301, { location: '/CubeForge/' }).end();
    // Another page of the same address, to see that CubeForge leaves its data alone.
    if (path === '/other/') return reply.writeHead(200, { 'content-type': 'text/html' }).end('<h1>Another page</h1>');
    let file = path.startsWith('/CubeForge/') ? join(site.folder, normalize(path.slice(11))) : ''; if (file && existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    const trouble = site.trouble(path); if (!file || !existsSync(file) || trouble === '404') return reply.writeHead(404, { 'content-type': 'text/html' }).end('<h1>404</h1>');
    const body = readFileSync(file); reply.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': body.length, 'cache-control': 'max-age=600' });
    const step = site.speed ? Math.ceil(site.speed / 20) : 1 << 20;
    for (let at = 0; at < body.length; at += step) { if (trouble === 'cut' && at > body.length / 2) return reply.destroy(); reply.write(body.subarray(at, at + step)); if (site.speed) await new Promise((r) => setTimeout(r, 50)); if (reply.destroyed) return; }
    reply.end();
  });
  await new Promise<void>((r) => server.listen(port, r)); return site;
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) { const site = await serveSite(process.argv[2] ?? 'dist', Number(process.argv[3] ?? 4190)); console.log(site.url); }
