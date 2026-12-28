import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Analysis from '../src/models/Analysis.js';
import {password} from '../src/validators/auth.validators.js';
import { getEnvironment } from '../src/config/env.js';

test('Atlas environment selects codeinsight', () => {
  const env = getEnvironment();
  assert.equal(new URL(env.mongoUri).pathname, '/codeinsight');
});
test('unknown route returns consistent 404', async () => {
  const response = await request(app).get('/api/unknown');
  assert.equal(response.status, 404);
  assert.equal(response.body.success, false);
});
test('CORS allows both development origins', async () => {
  for (const origin of ['http://localhost:5173', 'http://127.0.0.1:5173']) {
    const response = await request(app).get('/api/unknown').set('Origin', origin);
    assert.equal(response.headers['access-control-allow-origin'], origin);
  }
});
test('models reject invalid values and hide password by default', () => {
  assert.ok(new User({ fullName: 'A', email: 'bad', password: 'x' }).validateSync());
  assert.ok(new Analysis({ qualityScore: 120 }).validateSync());
  assert.equal(User.schema.path('password').options.select, false);
});
test('Atlas test database connection', async () => {
  const uri = getEnvironment().mongoUri;
  const connection = mongoose.createConnection(uri, { dbName: 'codeinsight_test', serverSelectionTimeoutMS: 10000 });
  try { await connection.asPromise(); assert.equal(connection.readyState, 1); }
  finally { await connection.close(); }
});

test('CORS omits credentials access for an unapproved origin', async () => {
  const response = await request(app).get('/api/unknown').set('Origin', 'https://unapproved.example');
  assert.equal(response.headers['access-control-allow-origin'], undefined);
});

test('new passwords cannot exceed the bcrypt UTF-8 input limit', () => {
  assert.throws(() => password('Abc123!' + '\u00e9'.repeat(33)), /72 UTF-8 bytes/);
  assert.equal(password('Abc123!' + '\u00e9'.repeat(32)).length, 39);
});

test('authentication attempts are rate limited', async () => {
  for (let attempt = 0; attempt < 10; attempt++) {
    await request(app).post('/api/auth/login').send({}).expect(400);
  }
  await request(app).post('/api/auth/login').send({}).expect(429);
});
