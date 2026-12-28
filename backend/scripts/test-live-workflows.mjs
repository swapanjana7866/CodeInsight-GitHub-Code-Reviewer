import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import {getEnvironment} from '../src/config/env.js';
import User from '../src/models/User.js';
import Repository from '../src/models/Repository.js';
import Analysis from '../src/models/Analysis.js';
import Report from '../src/models/Report.js';
import AdminAuditLog from '../src/models/AdminAuditLog.js';

const api=request(app);
const accountIds=[];
async function account(role) {
  const response=await api.post('/api/auth/register').send({
    fullName:'CodeInsight test account',email:`e2e-${randomUUID()}@example.test`,
    password:'Disposable-test-Password-42!',confirmPassword:'Disposable-test-Password-42!'
  }).expect(201);
  const id=response.body.data.id;
  accountIds.push(id);
  if(role==='admin')await User.updateOne({_id:id},{role});
  const cookies=response.headers['set-cookie'];
  assert.match(cookies.find(cookie=>cookie.startsWith('ci_session=')),/HttpOnly/i);
  return {
    id,
    cookies:cookies.map(cookie=>cookie.split(';')[0]).join('; '),
    csrf:cookies.find(cookie=>cookie.startsWith('ci_csrf=')).split(';')[0].slice('ci_csrf='.length)
  };
}
function call(account,method,path,csrf=true) {
  const query=api[method](`/api${path}`).set('Cookie',account.cookies);
  if(csrf)query.set('x-csrf-token',account.csrf);
  return query;
}
async function status(account,id) {
  return (await call(account,'get',`/analysis/${id}/status`).expect(200)).body.data;
}
async function analyze(account,repositoryId) {
  const attempts=await Promise.all([
    call(account,'post','/analysis/run').send({repositoryId}),
    call(account,'post','/analysis/run').send({repositoryId})
  ]);
  assert.deepEqual(attempts.map(response=>response.status).sort(),[202,409]);
  const started=attempts.find(response=>response.status===202).body.data;
  assert.match(started.id,/^[a-f0-9]{24}$/);
  assert.equal(started.progress,0);
  const end=Date.now()+185000;
  let progress=0;
  while(Date.now()<end) {
    const job=await status(account,started.id);
    assert.ok(job.progress>=progress);
    progress=job.progress;
    assert.ok(!['failed','cancelled'].includes(job.status),job.errorMessage);
    if(['completed','partially_completed'].includes(job.status)) {
      assert.equal(progress,100);
      return started.id;
    }
    await delay(1500);
  }
  throw new Error('Analysis did not finish');
}
async function repository(account,url) {
  const preview=(await call(account,'post','/github/preview').send({url}).expect(200)).body.data;
  const imported=(await call(account,'post','/repositories/import').send({url}).expect(201)).body.data;
  assert.equal(imported.githubId,preview.githubId);
  return imported;
}

await mongoose.connect(getEnvironment().mongoUri,{dbName:'codeinsight_test',serverSelectionTimeoutMS:10000});
try {
  const member=await account('user');
  const admin=await account('admin');
  console.log('Disposable accounts registered in codeinsight_test');
  for(const path of ['stats','users','repositories','analyses','system-health','ai-usage','activity-logs']) {
    await call(member,'get',`/admin/${path}`).expect(403);
    await call(admin,'get',`/admin/${path}`).expect(200);
  }
  await api.get('/api/health').expect(200);
  const health=(await call(admin,'get','/admin/system-health').expect(200)).body.data;
  assert.equal(health.mongodb,'connected');
  assert.equal(health.python,'connected');
  await call(admin,'patch',`/admin/users/${member.id}/suspend`,false).expect(403);
  await call(admin,'patch',`/admin/users/${member.id}/suspend`).expect(200);
  await call(member,'get','/auth/me').expect(401);
  await call(admin,'patch',`/admin/users/${member.id}/reactivate`,false).expect(403);
  await call(admin,'patch',`/admin/users/${member.id}/reactivate`).expect(200);
  const audit=await AdminAuditLog.find({administratorId:admin.id,targetId:member.id}).distinct('action');
  assert.deepEqual(audit.sort(),['user.reactivate','user.suspend']);
  const loginId=(await User.findById(member.id)).email;
  const login=await api.post('/api/auth/login').send({email:loginId,password:'Disposable-test-Password-42!'}).expect(200);
  const cookies=login.headers['set-cookie'].map(value=>value.split(';')[0]);
  member.cookies=cookies.join('; ');
  member.csrf=cookies.find(value=>value.startsWith('ci_csrf=')).slice('ci_csrf='.length);
  console.log('Admin role gates, user suspension and reactivation, audit records, and real service health passed');
  const js=await repository(member,'https://github.com/jonschlinkert/is-number');
  const py=await repository(member,'https://github.com/pallets/markupsafe');
  for(const repo of [js,py]) {
    const query=new URLSearchParams({search:repo.repositoryName,language:repo.primaryLanguage});
    const list=await call(member,'get',`/repositories?${query}`).expect(200);
    assert.ok(list.body.data.items.some(item=>item._id===repo._id));
    const tree=await call(member,'get',`/repositories/${repo._id}/tree`).expect(200);
    assert.ok(tree.body.data.supportedCount>0);
    await call(member,'post',`/repositories/${repo._id}/refresh`).expect(200);
    const bookmark=await call(member,'patch',`/repositories/${repo._id}/bookmark`).send({bookmarked:true}).expect(200);
    assert.equal(bookmark.body.data.bookmarked,true);
  }
  console.log('Live GitHub preview, import, filter, tree, refresh and bookmarking passed');
  const ids=[];
  const reviewed=[];
  for(const [repo,language] of [[js,'JavaScript'],[py,'Python'],[js,'JavaScript']]) {
    const id=await analyze(member,repo._id);
    ids.push(id);
    const report=(await call(member,'get',`/reports/${id}/json`).expect(200)).body.report;
    assert.ok(report.fileMetrics.some(file=>file.language===language&&!file.failed));
    assert.ok(report.findings.some(finding=>finding.improvement),`Missing ${language} findings`);
    assert.ok(Number.isFinite(report.overallScore),`Missing ${language} score`);
    assert.equal((await Report.findOne({analysisId:id})).overallScore,report.overallScore);
    reviewed.push(report);
    console.log(`${language} report persisted with score ${report.overallScore} and ${report.findings.length} findings`);
  }
  const pdf=await call(member,'get',`/reports/${ids[0]}/pdf`).buffer(true).expect('Content-Type',/application\/pdf/).expect(200);
  assert.equal(pdf.body.subarray(0,5).toString(),'%PDF-');
  await call(admin,'get',`/reports/${ids[0]}/json`).expect(404);
  const history=(await call(member,'get','/analysis/history').expect(200)).body.data.items;
  assert.ok(ids.every(id=>history.some(job=>job._id===id)));
  const comparison=await call(member,'post','/reports/compare').send({firstId:ids[0],secondId:ids[2]}).expect(200);
  assert.equal(comparison.body.data.changes.overall,0);
  await call(member,'post',`/analysis/${ids[0]}/cancel`).expect(409);
  await call(member,'get',`/reports/${ids[0]}/json`).expect(200);
  assert.equal(comparison.body.data.first.coverage,100);
  assert.deepEqual(comparison.body.data.first.categories,reviewed[0].categoryScores);
  assert.equal(comparison.body.data.changes.categories.security,0);
  const dashboard=(await call(member,'get','/dashboard/stats').expect(200)).body.data;
  const security=reviewed.map(report=>report.categoryScores.security).filter(Number.isFinite);
  assert.ok(security.length>0);
  assert.equal(dashboard.completedAnalyses,reviewed.length);
  assert.ok(Math.abs(dashboard.averageSecurity-security.reduce((sum,score)=>sum+score,0)/security.length)<0.001);
  assert.equal(dashboard.totalFindings,history.reduce((sum,job)=>sum+job.totalIssues,0));
  const sorted=(await call(admin,'get','/admin/analyses?status=completed&sort=score&direction=asc&min=0&max=100').expect(200)).body.data.items;
  assert.ok(sorted.some(job=>job._id===ids[0]));
  assert.ok(sorted.every((job,index)=>index===0||job.qualityScore>=sorted[index-1].qualityScore));
  const scoredRepositories=await call(admin,'get','/admin/repositories?min=0&max=100').expect(200);
  assert.ok(scoredRepositories.body.data.items.some(repo=>repo._id===js._id));
  const activeUsers=await call(admin,'get',`/admin/users?status=active&search=${loginId}`).expect(200);
  assert.equal(activeUsers.body.data.items[0]?._id,member.id);
  const pending=(await call(member,'post','/analysis/run').send({repositoryId:py._id}).expect(202)).body.data.id;
  await call(admin,'post',`/admin/analyses/${pending}/cancel`).expect(200);
  assert.equal((await status(member,pending)).status,'cancelled');
  assert.equal(await Report.countDocuments({analysisId:pending}),0);
  const cancellationLogs=await call(admin,'get','/admin/activity-logs?action=analysis.cancel').expect(200);
  assert.ok(cancellationLogs.body.data.items.some(log=>log.targetId===pending));
  const ownerJob=(await call(member,'post','/analysis/run').send({repositoryId:py._id}).expect(202)).body.data.id;
  await call(admin,'post',`/analysis/${ownerJob}/cancel`).expect(404);
  await call(member,'post',`/analysis/${ownerJob}/cancel`,false).expect(403);
  await call(member,'post',`/analysis/${ownerJob}/cancel`).expect(202);
  assert.equal((await status(member,ownerJob)).status,'cancelled');
  for(const repo of [js,py])await call(member,'delete',`/repositories/${repo._id}`).expect(200);
  assert.equal(await Report.countDocuments({userId:member.id}),0);
  console.log('PDF/JSON, ownership, history, comparison, cancellation, and cascading repository deletion passed');
} finally {
  try {
    const scoped={userId:{$in:accountIds}};
    await Report.deleteMany(scoped);
    await Analysis.deleteMany(scoped);
    await Repository.deleteMany(scoped);
    await AdminAuditLog.deleteMany({administratorId:{$in:accountIds}});
    await User.deleteMany({_id:{$in:accountIds}});
  } finally {
    await mongoose.disconnect();
  }
}
