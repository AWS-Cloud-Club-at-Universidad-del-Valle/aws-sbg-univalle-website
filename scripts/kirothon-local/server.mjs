import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createScript } from '../../tests/apps-script/services.js';

const {
  STAFF_KEY,
  SUBMIT_OPENS_AT = '2000-01-01T00:00:00Z',
  SUBMIT_DEADLINE = '2100-01-01T00:00:00Z',
  GITHUB_TOKEN,
  KIROTHON_FILE: file = '/tmp/kirothon-local.json',
} = process.env;

// UrlFetchApp es síncrono. Pasamos los encabezados por stdin para ocultar el token en ps.
function github(url, { headers }) {
  if (new URL(url).origin !== 'https://api.github.com') throw new Error('Origen inesperado');
  const output = execFileSync('curl', [
    '-q', '-sS', '--max-time', '15', '-H', '@-', '-w', '%{http_code}', url,
  ], {
    encoding: 'utf8',
    input: Object.entries(headers).map(([k, v]) => k + ': ' + v).join('\n') + '\n',
  });
  const status = Number(output.slice(-3));
  if (status !== 200) console.warn('GitHub HTTP', status);
  return { getResponseCode: () => status, getContentText: () => output.slice(0, -3) };
}

if (!STAFF_KEY) throw new Error('Define STAFF_KEY en el entorno local');

const { tables, doPost } = createScript(
  { STAFF_KEY, SUBMIT_OPENS_AT, SUBMIT_DEADLINE, GITHUB_TOKEN }, github, Date,
  existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {},
);

createServer(async (req, res) => {
  const origin = 'http://localhost:4321';
  if (req.headers.origin && req.headers.origin !== origin) return res.writeHead(403).end();
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  if (req.method === 'OPTIONS' || req.method === 'GET') return res.writeHead(204).end();
  if (req.method !== 'POST') return res.writeHead(405).end();
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    let body = '';
    for await (const chunk of req.setEncoding('utf8')) body += chunk;
    const result = doPost(body);
    const rows = Object.fromEntries(Object.entries(tables).map(([name, sheet]) => [name, sheet.rows]));
    writeFileSync(file + '.tmp', JSON.stringify(rows), { mode: 0o600, flag: 'wx' });
    renameSync(file + '.tmp', file);
    res.end(result);
  } catch (error) {
    console.error(error.message);
    res.writeHead(500).end(JSON.stringify({ ok: false, error: 'Error del servidor local' }));
  }
}).listen(8787, '127.0.0.1', () => console.log('http://localhost:8787', file));
