'use strict';

const express      = require('express');
const compression  = require('compression');
const helmet       = require('helmet');
const fs           = require('fs');
const path         = require('path');
const { randomUUID } = require('crypto');
const { transmitMelody } = require('./hamming');

const app  = express();
const PORT = process.env.PORT || 3000;
const PROD = process.env.NODE_ENV === 'production';

// DATA_PATH permite apuntar a un volumen persistente en plataformas cloud
const DB_FILE = process.env.DATA_PATH
  ? path.join(process.env.DATA_PATH, 'db.json')
  : path.join(__dirname, 'db.json');

// ── Seguridad ────────────────────────────────────────────────────
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc:  ["'self'"],
      scriptSrc:   ["'self'"],
      styleSrc:    ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc:     ["'self'", 'https://fonts.gstatic.com'],
      imgSrc:      ["'self'", 'data:'],
      connectSrc:  ["'self'"],
      mediaSrc:    ["'self'"],
    },
  },
  crossOriginEmbedderPolicy: false,
}));

// ── Compresión & parsing ─────────────────────────────────────────
app.use(compression());
app.use(express.json({ limit: '50kb' }));

// ── Archivos estáticos ───────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public'), {
  maxAge: PROD ? '7d' : 0,
  etag:   true,
}));

// ── Persistencia ─────────────────────────────────────────────────
function loadDb() {
  try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); }
  catch { return { melodies: [] }; }
}
function saveDb(data) {
  // Escribe en fichero temporal primero para evitar corrupción
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

// ── Presets ───────────────────────────────────────────────────────
const PRESETS = [
  { key: 'twinkle',  name: '⭐ Twinkle',     melody: [0, 0, 4, 4, 5, 5, 4, 3] },
  { key: 'scale',    name: '🎼 Escala',       melody: [0, 1, 2, 3, 4, 5, 6, 7] },
  { key: 'penta',    name: '🎸 Pentatónica',  melody: [0, 2, 4, 7, 9, 7, 4, 0] },
  { key: 'arpeggio', name: '🎹 Arpegio',      melody: [0, 4, 7, 4, 0, 7, 4, 0] },
];

// ── Validación ────────────────────────────────────────────────────
function validMelody(m) {
  return Array.isArray(m) && m.length >= 1 && m.length <= 16 &&
    m.every(n => Number.isInteger(n) && n >= 0 && n <= 15);
}

// ── Rutas API ─────────────────────────────────────────────────────
app.get('/api/presets', (_req, res) => {
  res.json({ presets: PRESETS });
});

app.post('/api/transmit', (req, res) => {
  const { melody, errorRate = 0.15 } = req.body;
  if (!validMelody(melody))
    return res.status(400).json({ error: 'melody: array de 1-16 enteros (0-15)' });
  if (typeof errorRate !== 'number' || errorRate < 0 || errorRate > 1)
    return res.status(400).json({ error: 'errorRate: número entre 0 y 1' });

  const notes = transmitMelody(melody, errorRate);
  const stats = {
    total:     notes.length,
    clean:     notes.filter(n => !n.hasError).length,
    corrected: notes.filter(n =>  n.hasError && n.isOk).length,
    failed:    notes.filter(n => !n.isOk).length,
    errorRate,
  };
  res.json({ notes, stats });
});

app.get('/api/melodies', (_req, res) => {
  res.json({ melodies: loadDb().melodies });
});

app.post('/api/melodies', (req, res) => {
  const { name, melody } = req.body;
  if (!name || typeof name !== 'string' || name.trim().length === 0 || name.length > 50)
    return res.status(400).json({ error: 'nombre inválido (máx 50 chars)' });
  if (!validMelody(melody))
    return res.status(400).json({ error: 'melodía inválida' });

  const db    = loadDb();
  const entry = { id: randomUUID(), name: name.trim(), melody, createdAt: new Date().toISOString() };
  db.melodies.unshift(entry);
  if (db.melodies.length > 100) db.melodies = db.melodies.slice(0, 100);
  saveDb(db);
  res.status(201).json(entry);
});

app.delete('/api/melodies/:id', (req, res) => {
  const db     = loadDb();
  const before = db.melodies.length;
  db.melodies  = db.melodies.filter(m => m.id !== req.params.id);
  if (db.melodies.length === before)
    return res.status(404).json({ error: 'melodía no encontrada' });
  saveDb(db);
  res.json({ ok: true });
});

// ── Health check (útil para plataformas cloud) ────────────────────
app.get('/health', (_req, res) => res.json({ ok: true }));

// ── 404 para rutas API desconocidas ──────────────────────────────
app.use('/api', (_req, res) => res.status(404).json({ error: 'ruta no encontrada' }));

// ── Manejo global de errores ──────────────────────────────────────
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: PROD ? 'error interno' : err.message });
});

// ── Arranque ──────────────────────────────────────────────────────
app.listen(PORT, '0.0.0.0', () => {
  console.log(`🎵  Melodía Corrompida  →  http://localhost:${PORT}`);
  console.log(`    Entorno: ${PROD ? 'producción' : 'desarrollo'}`);
  console.log(`    DB:      ${DB_FILE}`);
});
