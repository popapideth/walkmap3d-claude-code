/** Load and save for /editor. Runs only inside the Vite dev server, never in the built site. */
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import type { MapData } from '../src/map/types.ts';
import { validateMap } from '../src/map/validate.ts';

export type Check = { passed: string[] };
type SaveResult = { status: 200; version: string } | { status: 400; problems: string[] } | { status: 409 };

const MAP = 'public/data/map.json';
const CHECK = 'docs/map-check.json';
const read = (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : '');

export function loadEditorData(root: string): { map: MapData; check: Check; version: string } {
  const map = read(join(root, MAP));
  const check = read(join(root, CHECK));
  return {
    map: JSON.parse(map),
    check: check ? JSON.parse(check) : { passed: [] },
    version: createHash('sha1').update(map).update('\0').update(check).digest('hex'),
  };
}

/** One entry per line, so a change to one house is a one-line difference in git. */
function format(map: MapData) {
  const parts = Object.entries(map).map(([key, value]) =>
    Array.isArray(value) && value.length
      ? `  ${JSON.stringify(key)}: [\n    ${value.map((v) => JSON.stringify(v)).join(',\n    ')}\n  ]`
      : `  ${JSON.stringify(key)}: ${JSON.stringify(value)}`);
  return `{\n${parts.join(',\n')}\n}\n`;
}

export function saveEditorData(root: string, body: unknown): SaveResult {
  const { map, check, version } = (body ?? {}) as { map?: unknown; check?: Check; version?: string };
  const problems = validateMap(map);
  if (!Array.isArray(check?.passed) || !check.passed.every((z) => typeof z === 'string'))
    problems.push('ผลตรวจโซนไม่ถูกต้อง');
  if (problems.length) return { status: 400, problems };
  const mapText = format(map as MapData);
  const checkText = `${JSON.stringify({ passed: check!.passed })}\n`;
  const current = loadEditorData(root).version;
  if (version !== current) {
    // A repeat of a save that worked but whose reply was lost is not a conflict.
    const same = read(join(root, MAP)) === mapText && read(join(root, CHECK)) === checkText;
    return same ? { status: 200, version: current } : { status: 409 };
  }
  writeFileSync(join(root, MAP), mapText);
  writeFileSync(join(root, CHECK), checkText);
  return { status: 200, version: loadEditorData(root).version };
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(body));
}

/** Only our own page may save: JSON from the same host, which other websites cannot send without permission. */
function sameOrigin(req: IncomingMessage) {
  const { origin, host } = req.headers;
  if (!req.headers['content-type']?.startsWith('application/json')) return false;
  if (!origin) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function editorPlugin(): Plugin {
  return {
    name: 'map-editor',
    apply: 'serve',
    configureServer(server) {
      const root = server.config.root;
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split('?')[0];
        if (!path?.startsWith('/__editor/')) return next();
        try {
          if (path === '/__editor/data' && req.method === 'GET') return send(res, 200, loadEditorData(root));
          if (path === '/__editor/map.jpg' && req.method === 'GET') {
            res.setHeader('content-type', 'image/jpeg');
            return void createReadStream(join(root, 'docs/ref/map.jpg')).pipe(res);
          }
          if (path === '/__editor/save' && req.method === 'POST') {
            if (!sameOrigin(req)) return send(res, 403, {});
            const chunks: Buffer[] = [];
            let size = 0;
            req.on('data', (chunk: Buffer) => {
              size += chunk.length;
              if (size > 5_000_000) req.destroy();
              else chunks.push(chunk);
            });
            req.on('end', () => {
              try {
                const result = saveEditorData(root, JSON.parse(Buffer.concat(chunks).toString('utf8')));
                send(res, result.status, result);
              } catch {
                send(res, 500, {});
              }
            });
            return;
          }
          send(res, 404, {});
        } catch {
          send(res, 500, {});
        }
      });
    },
  };
}
