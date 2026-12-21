import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4242);
const DROP_DIR = path.join(__dirname, 'dropped');
const META_PATH = path.join(DROP_DIR, '.index.json');

fs.mkdirSync(DROP_DIR, { recursive: true });

const MIME_MAP = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.m4v': 'video/x-m4v',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json',
  '.zip': 'application/zip',
  '.rar': 'application/vnd.rar',
  '.7z': 'application/x-7z-compressed',
  '.csv': 'text/csv',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

function getMime(filename) {
  const ext = path.extname(filename).toLowerCase();
  return MIME_MAP[ext] || 'application/octet-stream';
}

function sanitizeFilename(name) {
  const base = path.basename(name || 'file');
  return base.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').slice(0, 180) || 'file';
}

function loadIndex() {
  try {
    if (!fs.existsSync(META_PATH)) return [];
    const parsed = JSON.parse(fs.readFileSync(META_PATH, 'utf8'));
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && item.id && item.diskName && fs.existsSync(path.join(DROP_DIR, item.diskName)));
  } catch {
    return [];
  }
}

function saveIndex(items) {
  fs.writeFileSync(META_PATH, JSON.stringify(items, null, 2), 'utf8');
}

let files = loadIndex();
const sseClients = new Set();

function broadcast(eventName, payload) {
  const msg = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(msg);
    } catch {
      sseClients.delete(res);
    }
  }
}

function getLanAddresses() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const list of Object.values(nets)) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.')) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

function toPublicFile(item) {
  const mime = item.mime || getMime(item.name);
  return {
    id: item.id,
    name: item.name,
    size: item.size,
    mime,
    isImage: mime.startsWith('image/'),
    isVideo: mime.startsWith('video/'),
    addedAt: item.addedAt,
    url: `/api/files/${encodeURIComponent(item.id)}`,
  };
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Filename',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

function buildHtmlPage(lanIps) {
  const primaryIp = lanIps[0] || 'localhost';
  const connectAddr = `${primaryIp}:${PORT}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
<title>Starlink Drop</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100dvh;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
    background: #090e1a;
    color: #f8fafc;
    padding: 20px;
  }
  .wrap { max-width: 720px; margin: 0 auto; }
  header {
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    margin-bottom: 18px; flex-wrap: wrap;
  }
  h1 { margin: 0; font-size: 22px; letter-spacing: -0.02em; }
  .pill {
    display: inline-flex; align-items: center; gap: 8px;
    padding: 8px 13px; border-radius: 999px;
    background: rgba(56,189,248,0.14); border: 1px solid rgba(56,189,248,0.35);
    color: #bae6fd; font-size: 13px; font-weight: 600;
  }
  .dot { width: 8px; height: 8px; border-radius: 999px; background: #22c55e; }
  .dropzone {
    border: 2px dashed rgba(148,163,184,0.35);
    border-radius: 22px;
    padding: 46px 20px;
    text-align: center;
    background: rgba(15,23,42,0.75);
    transition: border-color 0.15s, background 0.15s, transform 0.15s;
    cursor: pointer;
    margin-bottom: 20px;
  }
  .dropzone.drag {
    border-color: #38bdf8;
    background: rgba(56,189,248,0.12);
    transform: scale(1.01);
  }
  .dropzone strong { display: block; font-size: 18px; margin-bottom: 6px; }
  .dropzone span { color: #94a3b8; font-size: 13.5px; }
  .bar {
    display: flex; align-items: center; justify-content: space-between;
    margin-bottom: 10px;
  }
  .bar h2 { margin: 0; font-size: 14px; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.05em; }
  button {
    border: 1px solid rgba(148,163,184,0.25);
    background: rgba(255,255,255,0.07);
    color: #f8fafc;
    border-radius: 10px;
    padding: 7px 12px;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }
  button:hover { background: rgba(255,255,255,0.13); }
  button.danger { color: #fca5a5; border-color: rgba(239,68,68,0.35); }
  .list { display: flex; flex-direction: column; gap: 8px; }
  .card {
    display: flex; align-items: center; gap: 12px;
    padding: 11px 13px; border-radius: 16px;
    background: rgba(15,23,42,0.85);
    border: 1px solid rgba(148,163,184,0.16);
  }
  .thumb {
    width: 48px; height: 48px; border-radius: 10px;
    object-fit: cover; background: rgba(255,255,255,0.06);
    display: flex; align-items: center; justify-content: center;
    font-size: 11px; font-weight: 700; color: #94a3b8; flex-shrink: 0;
  }
  .meta { flex: 1; min-width: 0; }
  .name { font-weight: 600; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sub { font-size: 12px; color: #94a3b8; margin-top: 2px; }
  .actions { display: flex; gap: 6px; }
  a.btn {
    text-decoration: none; color: #f8fafc;
    background: #0284c7; padding: 7px 11px; border-radius: 10px;
    font-size: 12.5px; font-weight: 600;
  }
  .empty { text-align: center; color: #64748b; padding: 28px; font-size: 14px; }
  .status { font-size: 12.5px; color: #7dd3fc; min-height: 18px; margin-bottom: 10px; }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <h1>Starlink Drop</h1>
    <div class="pill"><span class="dot"></span> iPhone App Server: <code id="addr">${connectAddr}</code></div>
  </header>

  <div class="dropzone" id="dz">
    <strong>Drag &amp; drop any files here</strong>
    <span>or click to pick files — they appear instantly on your iPhone</span>
    <input type="file" id="picker" multiple hidden />
  </div>

  <div class="status" id="status"></div>

  <div class="bar">
    <h2 id="count">Dropped Files (0)</h2>
    <button class="danger" id="clearAll">Clear All</button>
  </div>
  <div class="list" id="list"></div>
</div>

<script>
const dz = document.getElementById('dz');
const picker = document.getElementById('picker');
const listEl = document.getElementById('list');
const countEl = document.getElementById('count');
const statusEl = document.getElementById('status');

function fmtBytes(n) {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  if (n < 1024 * 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB';
  return (n / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
}

function render(items) {
  countEl.textContent = 'Dropped Files (' + items.length + ')';
  if (!items.length) {
    listEl.innerHTML = '<div class="empty">No files dropped yet.</div>';
    return;
  }
  listEl.innerHTML = '';
  for (const f of items) {
    const card = document.createElement('div');
    card.className = 'card';
    const thumb = f.isImage
      ? '<img class="thumb" src="' + f.url + '" alt="" />'
      : '<div class="thumb">' + (f.name.split('.').pop() || 'FILE').slice(0, 4).toUpperCase() + '</div>';
    card.innerHTML =
      thumb +
      '<div class="meta"><div class="name"></div><div class="sub">' + fmtBytes(f.size) + '</div></div>' +
      '<div class="actions"><a class="btn" href="' + f.url + '" download>Save</a><button class="danger" data-del="' + f.id + '">Delete</button></div>';
    card.querySelector('.name').textContent = f.name;
    card.querySelector('[data-del]').onclick = async () => {
      await fetch('/api/files/' + encodeURIComponent(f.id), { method: 'DELETE' });
    };
    listEl.appendChild(card);
  }
}

async function refresh() {
  const res = await fetch('/api/files');
  const data = await res.json();
  render(data.files || []);
}

async function uploadFiles(fileList) {
  const arr = Array.from(fileList || []);
  for (const file of arr) {
    statusEl.textContent = 'Sending ' + file.name + '…';
    const res = await fetch('/api/upload', {
      method: 'POST',
      headers: {
        'X-Filename': encodeURIComponent(file.name),
        'Content-Type': file.type || 'application/octet-stream',
      },
      body: file,
    });
    if (!res.ok) statusEl.textContent = 'Failed to send ' + file.name;
  }
  statusEl.textContent = arr.length ? 'Sent ' + arr.length + ' file' + (arr.length === 1 ? '' : 's') + '!' : '';
  setTimeout(() => { statusEl.textContent = ''; }, 2500);
}

dz.addEventListener('click', () => picker.click());
picker.addEventListener('change', () => { uploadFiles(picker.files); picker.value = ''; });
['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('drag'); }));
['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('drag'); }));
dz.addEventListener('drop', (e) => uploadFiles(e.dataTransfer.files));

document.getElementById('clearAll').onclick = async () => {
  await fetch('/api/files', { method: 'DELETE' });
};

const es = new EventSource('/api/events');
es.addEventListener('files', (e) => {
  try { render(JSON.parse(e.data)); } catch {}
});

refresh();
</script>
</body>
</html>`;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Filename',
    });
    res.end();
    return;
  }

  if (req.method === 'GET' && pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(buildHtmlPage(getLanAddresses()));
    return;
  }

  if (req.method === 'GET' && pathname === '/api/ping') {
    sendJson(res, 200, {
      ok: true,
      name: os.hostname(),
      count: files.length,
      ips: getLanAddresses(),
      port: PORT,
    });
    return;
  }

  if (req.method === 'GET' && pathname === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });
    res.write(`event: files\ndata: ${JSON.stringify(files.map(toPublicFile))}\n\n`);
    sseClients.add(res);
    req.on('close', () => sseClients.delete(res));
    return;
  }

  if (req.method === 'GET' && pathname === '/api/files') {
    sendJson(res, 200, { files: files.map(toPublicFile) });
    return;
  }

  if (req.method === 'DELETE' && pathname === '/api/files') {
    for (const item of files) {
      try {
        fs.unlinkSync(path.join(DROP_DIR, item.diskName));
      } catch {}
    }
    files = [];
    saveIndex(files);
    broadcast('files', []);
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/upload') {
    const rawHeader = req.headers['x-filename'] || 'file';
    let decoded = 'file';
    try {
      decoded = decodeURIComponent(String(rawHeader));
    } catch {
      decoded = String(rawHeader);
    }
    const cleanName = sanitizeFilename(decoded);
    const id = crypto.randomBytes(6).toString('hex');
    const diskName = `${id}_${cleanName}`;
    const destPath = path.join(DROP_DIR, diskName);
    const ws = fs.createWriteStream(destPath);
    let size = 0;

    req.on('data', (chunk) => {
      size += chunk.length;
    });

    req.pipe(ws);

    ws.on('finish', () => {
      const mime = String(req.headers['content-type'] || '').split(';')[0] || getMime(cleanName);
      const entry = {
        id,
        name: cleanName,
        diskName,
        size,
        mime: mime === 'application/octet-stream' ? getMime(cleanName) : mime,
        addedAt: new Date().toISOString(),
      };
      files.unshift(entry);
      saveIndex(files);
      const pub = files.map(toPublicFile);
      broadcast('files', pub);
      sendJson(res, 201, { ok: true, file: toPublicFile(entry) });
    });

    ws.on('error', (err) => {
      sendJson(res, 500, { error: err.message });
    });
    return;
  }

  if (pathname.startsWith('/api/files/')) {
    const id = decodeURIComponent(pathname.slice('/api/files/'.length));
    const idx = files.findIndex((f) => f.id === id);
    if (idx === -1) {
      sendJson(res, 404, { error: 'File not found' });
      return;
    }
    const item = files[idx];
    const fullPath = path.join(DROP_DIR, item.diskName);

    if (req.method === 'DELETE') {
      try {
        fs.unlinkSync(fullPath);
      } catch {}
      files.splice(idx, 1);
      saveIndex(files);
      broadcast('files', files.map(toPublicFile));
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'GET') {
      if (!fs.existsSync(fullPath)) {
        sendJson(res, 404, { error: 'File missing on disk' });
        return;
      }
      const stat = fs.statSync(fullPath);
      const mime = item.mime || getMime(item.name);
      res.writeHead(200, {
        'Content-Type': mime,
        'Content-Length': stat.size,
        'Content-Disposition': `attachment; filename="${item.name.replace(/"/g, '')}"`,
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(fullPath).pipe(res);
      return;
    }
  }

  sendJson(res, 404, { error: 'Not found' });
});

server.listen(PORT, '0.0.0.0', () => {
  const ips = getLanAddresses();
  console.log('====================================');
  console.log(' Starlink Drop Server is RUNNING');
  console.log(' PC Window : http://localhost:' + PORT);
  for (const ip of ips) {
    console.log(' iPhone IP : ' + ip + ':' + PORT);
  }
  console.log(' Files Dir : ' + DROP_DIR);
  console.log('====================================');
});
