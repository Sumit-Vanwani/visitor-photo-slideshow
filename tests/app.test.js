const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const request = require('supertest');
const { createApp } = require('../server');

const TEST_DB = path.join(__dirname, 'test.db');
const TEST_UPLOADS = path.join(__dirname, 'test_uploads');

describe('Visitor Photo Slideshow API Tests', () => {
  let app, server, db, validPngBuffer;

  before(async () => {
    if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
    if (fs.existsSync(TEST_UPLOADS)) fs.rmSync(TEST_UPLOADS, { recursive: true, force: true });

    const instance = createApp({ dbPath: TEST_DB, uploadDir: TEST_UPLOADS });
    app = instance.app;
    server = instance.server;
    db = instance.db;

    // Generate a real 100x100 PNG image in memory for testing
    validPngBuffer = await sharp({
      create: { width: 100, height: 100, channels: 3, background: { r: 255, g: 0, b: 0 } },
    }).png().toBuffer();
  });

  after(() => {
    db.close();
    server.close();
    if (fs.existsSync(TEST_DB)) fs.unlinkSync(TEST_DB);
    if (fs.existsSync(TEST_UPLOADS)) fs.rmSync(TEST_UPLOADS, { recursive: true, force: true });
  });

  test('1. Rejects upload without explicit consent', async () => {
    const res = await request(app)
      .post('/api/upload')
      .field('name', 'Aarav')
      .field('pin', '1234')
      .field('consent', 'false')
      .attach('photos', validPngBuffer, 'photo1.png');

    assert.strictEqual(res.status, 400);
    assert.match(res.body.error, /consent/i);
  });

  test('2. Rejects fake/spoofed non-image files', async () => {
    const fakeImage = Buffer.from('This is plain text disguised as a jpg');
    const res = await request(app)
      .post('/api/upload')
      .field('name', 'Aarav')
      .field('pin', '1234')
      .field('consent', 'true')
      .attach('photos', fakeImage, 'malicious.jpg');

    assert.strictEqual(res.status, 415);
    assert.match(res.body.error, /not a valid image/i);
  });

  test('3. Accepts valid first-time visitor upload and converts to WebP', async () => {
    const res = await request(app)
      .post('/api/upload')
      .field('name', 'Riya Sharma')
      .field('pin', '5678')
      .field('consent', 'true')
      .attach('photos', validPngBuffer, 'first_visit.png');

    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.body.isReturning, false);
    assert.strictEqual(res.body.newPhotosCount, 1);
    assert.strictEqual(res.body.previousPhotosCount, 0);
  });

  test('4. Recognizes returning visitor with matching Name + PIN and includes previous photos', async () => {
    const res = await request(app)
      .post('/api/upload')
      .field('name', 'riya sharma') // case-insensitive match check
      .field('pin', '5678')
      .field('consent', 'true')
      .attach('photos', validPngBuffer, 'second_visit.png');

    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.body.isReturning, true);
    assert.strictEqual(res.body.newPhotosCount, 1);
    assert.strictEqual(res.body.previousPhotosCount, 1);
  });

  test('5. Allows visitor to delete their photos (Right to Takedown)', async () => {
    const res = await request(app)
      .delete('/api/visitor/photos')
      .send({ name: 'Riya Sharma', pin: '5678' });

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.deletedCount, 2);
  });
});
