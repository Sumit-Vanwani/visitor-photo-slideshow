require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const multer = require('multer');
const sharp = require('sharp');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const PORT = process.env.PORT || 3000;
const SLIDE_DURATION_MS = parseInt(process.env.SLIDE_DURATION_MS || '5000', 10);
const MAX_FILE_SIZE_BYTES = parseInt(process.env.MAX_FILE_SIZE_MB || '10', 10) * 1024 * 1024;
const MAX_FILES = parseInt(process.env.MAX_FILES_PER_BATCH || '5', 10);
const CONSENT_VERSION = process.env.CONSENT_VERSION || 'v1.0';

function createApp(options = {}) {
  const dbPath = options.dbPath || path.join(__dirname, 'slideshow.db');
  const uploadDir = options.uploadDir || path.join(__dirname, 'uploads');

  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS visitors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      normalized_name TEXT NOT NULL,
      pin_hash TEXT NOT NULL,
      consent_given_at TEXT NOT NULL,
      consent_version TEXT NOT NULL,
      UNIQUE(normalized_name, pin_hash)
    );
    CREATE TABLE IF NOT EXISTS photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_id INTEGER NOT NULL,
      filename TEXT NOT NULL,
      uploaded_at TEXT NOT NULL,
      FOREIGN KEY(visitor_id) REFERENCES visitors(id) ON DELETE CASCADE
    );
  `);

  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: '*' } });

  app.use(express.json());
  app.use(express.static(path.join(__dirname, 'public')));
  app.use('/uploads', express.static(uploadDir));

  app.get('/api/config', (req, res) => {
    res.json({
      slideDurationMs: SLIDE_DURATION_MS,
      maxFileSizeMb: Math.round(MAX_FILE_SIZE_BYTES / (1024 * 1024)),
      maxFiles: MAX_FILES,
      consentVersion: CONSENT_VERSION,
    });
  });

  app.get('/api/recent-slides', (req, res) => {
    const rows = db.prepare(`
      SELECT p.filename, p.uploaded_at, v.name AS visitorName
      FROM photos p
      JOIN visitors v ON p.visitor_id = v.id
      ORDER BY p.uploaded_at DESC
      LIMIT 20
    `).all();

    const slides = rows.reverse().map((r) => ({
      url: `/uploads/${r.filename}`,
      visitorName: r.visitorName,
      isReturning: false,
      type: 'recent',
    }));
    res.json({ slides });
  });

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_FILE_SIZE_BYTES,
      files: MAX_FILES,
    },
  });

  const normalizeName = (name) => name.trim().replace(/\s+/g, ' ').toLowerCase();
  const hashPin = (pin) => crypto.createHash('sha256').update(String(pin).trim()).digest('hex');

  app.post('/api/upload', (req, res) => {
    upload.array('photos', MAX_FILES)(req, res, async (multerErr) => {
      if (multerErr) {
        if (multerErr.code === 'LIMIT_FILE_SIZE') {
          return res.status(413).json({ error: `Each photo must be under ${Math.round(MAX_FILE_SIZE_BYTES / (1024 * 1024))}MB.` });
        }
        if (multerErr.code === 'LIMIT_FILE_COUNT') {
          return res.status(400).json({ error: `Maximum ${MAX_FILES} photos allowed per upload.` });
        }
        return res.status(400).json({ error: multerErr.message });
      }

      try {
        const { name, pin, consent } = req.body;

        if (!name || !name.trim()) {
          return res.status(400).json({ error: 'Visitor name is required.' });
        }
        if (!pin || !/^\d{4}$/.test(String(pin).trim())) {
          return res.status(400).json({ error: 'A 4-digit numeric PIN is required to identify returning visits.' });
        }
        if (consent !== 'true') {
          return res.status(400).json({ error: 'Explicit public display consent is required.' });
        }
        if (!req.files || req.files.length === 0) {
          return res.status(400).json({ error: 'Please select at least one photo to upload.' });
        }

        const displayName = name.trim().replace(/\s+/g, ' ');
        const normName = normalizeName(displayName);
        const pinHash = hashPin(pin);
        const now = new Date().toISOString();

        const validatedBuffers = [];
        for (const file of req.files) {
          try {
            const meta = await sharp(file.buffer).metadata();
            if (!['jpeg', 'png', 'webp'].includes(meta.format)) {
              return res.status(415).json({ error: `Unsupported image format (${meta.format}). Use JPG, PNG, or WebP.` });
            }
            validatedBuffers.push(file.buffer);
          } catch (_) {
            return res.status(415).json({ error: `File "${file.originalname}" is not a valid image.` });
          }
        }

        let visitor = db.prepare('SELECT * FROM visitors WHERE normalized_name = ? AND pin_hash = ?').get(normName, pinHash);
        const isReturning = Boolean(visitor);

        if (!visitor) {
          const info = db.prepare(
            'INSERT INTO visitors (name, normalized_name, pin_hash, consent_given_at, consent_version) VALUES (?, ?, ?, ?, ?)'
          ).run(displayName, normName, pinHash, now, CONSENT_VERSION);
          visitor = { id: Number(info.lastInsertRowid), name: displayName };
        } else {
          db.prepare('UPDATE visitors SET consent_given_at = ?, consent_version = ? WHERE id = ?')
            .run(now, CONSENT_VERSION, visitor.id);
        }

        const previousPhotos = isReturning
          ? db.prepare('SELECT filename FROM photos WHERE visitor_id = ? ORDER BY uploaded_at ASC').all(visitor.id)
          : [];

        const newFilenames = [];
        const insertPhoto = db.prepare('INSERT INTO photos (visitor_id, filename, uploaded_at) VALUES (?, ?, ?)');

        for (const buf of validatedBuffers) {
          const filename = `${crypto.randomUUID()}.webp`;
          const filepath = path.join(uploadDir, filename);
          await sharp(buf)
            .rotate()
            .resize({ width: 1920, height: 1080, fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 85 })
            .toFile(filepath);

          insertPhoto.run(visitor.id, filename, now);
          newFilenames.push(filename);
        }

        const playlist = [
          ...newFilenames.map((f) => ({ url: `/uploads/${f}`, type: 'new' })),
          ...previousPhotos.map((p) => ({ url: `/uploads/${p.filename}`, type: 'previous' })),
        ];

        io.emit('slideshow:enqueue', {
          visitorName: visitor.name,
          isReturning,
          slides: playlist,
        });

        return res.status(201).json({
          success: true,
          visitorName: visitor.name,
          isReturning,
          newPhotosCount: newFilenames.length,
          previousPhotosCount: previousPhotos.length,
        });
      } catch (err) {
        console.error('Upload processing error:', err);
        return res.status(500).json({ error: 'Internal server error while processing photos.' });
      }
    });
  });

  app.delete('/api/visitor/photos', (req, res) => {
    const { name, pin } = req.body || {};
    if (!name || !pin) {
      return res.status(400).json({ error: 'Name and 4-digit PIN are required to remove photos.' });
    }
    const normName = normalizeName(name);
    const pinHash = hashPin(pin);

    const visitor = db.prepare('SELECT * FROM visitors WHERE normalized_name = ? AND pin_hash = ?').get(normName, pinHash);
    if (!visitor) {
      return res.status(404).json({ error: 'No matching visitor record found.' });
    }

    const photos = db.prepare('SELECT filename FROM photos WHERE visitor_id = ?').all(visitor.id);
    for (const p of photos) {
      const fp = path.join(uploadDir, p.filename);
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
    }

    db.prepare('DELETE FROM photos WHERE visitor_id = ?').run(visitor.id);
    db.prepare('DELETE FROM visitors WHERE id = ?').run(visitor.id);

    io.emit('slideshow:purge', { visitorName: visitor.name });
    return res.json({ success: true, deletedCount: photos.length });
  });

  return { app, server, io, db };
}

if (require.main === module) {
  const { server } = createApp();
  server.listen(PORT, () => {
    console.log(`Visitor Photo Slideshow running on http://localhost:${PORT}`);
    console.log(`- Visitor Upload Page: http://localhost:${PORT}/`);
    console.log(`- Smart TV Display:    http://localhost:${PORT}/display.html`);
  });
}

module.exports = { createApp };
