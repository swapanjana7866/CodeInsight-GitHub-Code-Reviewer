import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import User from '../src/models/User.js';
import { getEnvironment } from '../src/config/env.js';
import { requireRole } from '../src/middleware/auth.middleware.js';
const email=`phase3-${Date.now()}@example.test`,password='StrongPass#2026',newPassword='ChangedPass#2026';
const agent=request.agent(app);let id,csrf;
const token=r=>r.headers['set-cookie']?.find(c=>c.startsWith('ci_csrf='))?.split(';')[0].split('=')[1];
await mongoose.connect(getEnvironment().mongoUri,{dbName:'codeinsight_test',serverSelectionTimeoutMS:10000});
try {
 await test('validation rejects invalid email, weak password and mismatch',async()=>{
  for(const [mail,pw,confirm] of [['bad',password,password],[email,'weak','weak'],[email,password,'other']]) assert.equal((await request(app).post('/api/auth/register').send({fullName:'Test User',email:mail,password:pw,confirmPassword:confirm})).status,400);
 });
 await test('register, duplicate, hash exclusion',async()=>{
  const r=await agent.post('/api/auth/register').send({fullName:'Test User',email:email.toUpperCase(),password,confirmPassword:password});assert.equal(r.status,201);id=r.body.data.id;csrf=token(r);assert.ok(csrf);assert.equal(r.body.data.role,'user');assert.equal((await User.findById(id)).password,undefined);
  assert.equal((await request(app).post('/api/auth/register').send({fullName:'Test User',email,password,confirmPassword:password})).status,409);
 });
 await test('protected profile and CSRF',async()=>{
  assert.equal((await request(app).get('/api/auth/me')).status,401);assert.equal((await agent.get('/api/auth/me')).status,200);
  assert.equal((await agent.patch('/api/users/profile').send({fullName:'Updated User'})).status,403);
  assert.equal((await agent.patch('/api/users/profile').set('x-csrf-token',csrf).send({fullName:'Updated User'})).body.data.fullName,'Updated User');
  assert.equal((await agent.patch('/api/users/profile').set('x-csrf-token',csrf).send({role:'admin'})).status,400);
 });
 await test('logout invalidates session',async()=>{
  const login=await request(app).post('/api/auth/login').send({email,password});assert.equal(login.status,200);const old=login.headers['set-cookie'].find(c=>c.startsWith('ci_session='));
  assert.equal((await agent.post('/api/auth/logout').set('x-csrf-token',csrf)).status,200);assert.equal((await request(app).get('/api/auth/me').set('Cookie',old)).status,401);
 });
 await test('login failures and expired JWT',async()=>{
  assert.equal((await request(app).post('/api/auth/login').send({email,password:'WrongPass#2026'})).status,401);
  assert.equal((await request(app).get('/api/auth/me').set('Cookie','ci_session=invalid')).status,401);
  const expired=jwt.sign({ver:0},process.env.JWT_SECRET,{subject:id,issuer:'codeinsight',audience:'codeinsight-web',expiresIn:-1});assert.equal((await request(app).get('/api/auth/me').set('Cookie',`ci_session=${expired}`)).status,401);
 });
 await test('user cannot access an admin-only handler',async()=>{
  let result;
  requireRole('admin')({user:{role:'user'}},null,error=>{result=error});
  assert.equal(result.statusCode,403);
 });
 await test('change password invalidates session',async()=>{
  const r=await agent.post('/api/auth/login').send({email,password});csrf=token(r);assert.equal(r.status,200);
  assert.equal((await agent.patch('/api/users/change-password').set('x-csrf-token',csrf).send({currentPassword:password,newPassword,confirmPassword:newPassword})).status,200);
  assert.equal((await agent.get('/api/auth/me')).status,401);assert.equal((await request(app).post('/api/auth/login').send({email,password})).status,401);assert.equal((await request(app).post('/api/auth/login').send({email,password:newPassword})).status,200);
 });
} finally {if(id) await User.deleteOne({_id:id});await mongoose.disconnect();}
