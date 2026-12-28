import AIReview from '../src/models/AIReview.js';
﻿import test from 'node:test';import assert from 'node:assert/strict';import mongoose from 'mongoose';import request from 'supertest';import jwt from 'jsonwebtoken';
import app from '../src/app.js';import User from '../src/models/User.js';import Repository from '../src/models/Repository.js';import Analysis from '../src/models/Analysis.js';import Report from '../src/models/Report.js';import {getEnvironment} from '../src/config/env.js';import {processAnalysis,recoverInterruptedJobs} from '../src/services/analysis.service.js';
const marker=Date.now(),sha='a'.repeat(40),tree='b'.repeat(40);let owner,other,repo,job;
const cookie=u=>`ci_session=${jwt.sign({ver:0},process.env.JWT_SECRET,{subject:u.id,issuer:'codeinsight',audience:'codeinsight-web',expiresIn:'1h'})}; ci_csrf=test`;
await mongoose.connect(getEnvironment().mongoUri,{dbName:'codeinsight_test',serverSelectionTimeoutMS:10000});
try{owner=await User.create({fullName:'Analysis Owner',email:`analysis-${marker}@example.test`,password:'x'.repeat(60)});other=await User.create({fullName:'Other User',email:`other-analysis-${marker}@example.test`,password:'x'.repeat(60)});repo=await Repository.create({userId:owner.id,githubId:marker,owner:'example',repositoryName:'sample',repositoryUrl:'https://github.com/example/sample'});
 await test('real JS analyzer persists the pinned non-default branch and revision',async()=>{
  job=await Analysis.create({
   userId:owner.id,repositoryId:repo.id,status:'pending',startedAt:new Date(),
   branch:'feature/source',commitSHA:sha,treeSHA:tree
  });
  await processAnalysis(job.id,{
   metadata:async()=>assert.fail('A pinned run must not resolve the branch again'),
   collect:async(owner,name,pinnedTree)=>{
    assert.equal(pinnedTree,tree);
    return {files:[{path:'src/test.js',content:'const unused = 1; console.log(missing);'}],supportedCount:1,skipped:[],incompleteTree:false};
   },
   analyzePython:async()=>({results:[]})
  });
  const saved=await Analysis.findById(job.id);
  assert.equal(saved.status,'completed');
  assert.equal(saved.progress,100);
  const report=await Report.findOne({analysisId:job.id});
  assert.ok(report);
  assert.equal(report.branch,'feature/source');
  assert.equal(report.commitSHA,sha);
  assert.equal(report.overallScore,null);
  assert.ok(report.findings.some(finding=>finding.ruleId==='js/no-undef'));
  assert.ok(!JSON.stringify(report).includes('const unused = 1;'));
 });
 await test('analysis detail and history are user scoped',async()=>{assert.equal((await request(app).get(`/api/analysis/${job.id}`)).status,401);assert.equal((await request(app).get(`/api/analysis/${job.id}`).set('Cookie',cookie(other))).status,404);const own=await request(app).get(`/api/analysis/${job.id}`).set('Cookie',cookie(owner));assert.equal(own.status,200);assert.equal(own.body.data.report.scoreVersion,'1.0.0');assert.equal(own.body.data.report.overallScore,null);const history=await request(app).get('/api/analysis/history').set('Cookie',cookie(owner));assert.ok(history.body.data.items.some(x=>x._id===job.id))});
 await test('saved review uses the owned analysis ID, including empty and missing responses',async()=>{
  const client=request(app);
  const detail=await client.get(`/api/analysis/${job.id}`).set('Cookie',cookie(owner)).expect(200);
  const {analysis,report}=detail.body.data;
  assert.equal(analysis._id,job.id);
  assert.equal(report.analysisId,analysis._id);
  assert.notEqual(report._id,analysis._id);
  assert.notEqual(repo.id,analysis._id);

  const path=`/api/ai/review/${analysis._id}`;
  await client.get(path).expect(401);
  for(const wrongId of [report._id,repo.id,new mongoose.Types.ObjectId()]){
   const response=await client.get(`/api/ai/review/${wrongId}`).set('Cookie',cookie(owner)).expect(404);
   assert.equal(response.body.error,'Analysis not found');
  }
  const empty=await client.get(path).set('Cookie',cookie(owner)).expect(200);
  assert.equal(empty.body.data,null);

  const generatedAt=new Date();
  const cache=await AIReview.create({
   userId:owner.id,analysisId:analysis._id,model:'test-model',consentAt:generatedAt,generatedAt,
   summary:'Saved review fixture',improvements:[{recommendation:'Remove the unused declaration.'}]
  });
  try{
   const denied=await client.get(path).set('Cookie',cookie(other)).expect(404);
   assert.equal(denied.body.error,'Analysis not found');
   const saved=await client.get(path).set('Cookie',cookie(owner)).expect(200);
   assert.equal(saved.body.data._id,cache.id);
   assert.equal(saved.body.data.summary,cache.summary);
   assert.deepEqual(saved.body.data.improvements,cache.improvements);
   assert.equal(saved.body.data.generatedAt,generatedAt.toISOString());
  }finally{
   await AIReview.deleteOne({_id:cache._id,userId:owner.id});
  }
 });
 await test('a README-only default branch saves an unscored failed analysis with evidence',async()=>{
  const empty=await Analysis.create({userId:owner.id,repositoryId:repo.id,status:'pending'});
  try{
   await processAnalysis(empty.id,{
    metadata:async()=>({owner:'example',repositoryName:'sample',defaultBranch:'main',commitSHA:sha,treeSHA:tree}),
    collect:async()=>({files:[],skipped:[],supportedCount:0,totalTreeFiles:1,incompleteTree:false})
   });
   const saved=await Analysis.findById(empty.id);
   const report=await Report.findOne({analysisId:empty.id});
   assert.equal(saved.status,'failed');
   assert.equal(saved.progress,10);
   assert.match(saved.errorMessage,/no supported source files.*main/i);
   assert.equal(report.coverage.totalTreeFiles,1);
   assert.equal(report.coverage.analyzedFiles,0);
   assert.equal(report.coverage.percentage,null);
   assert.equal(report.overallScore,null);
   assert.ok(Object.values(report.categoryScores).every(score=>score===null));
  }finally{
   await Report.deleteOne({analysisId:empty.id,userId:owner.id});
   await Analysis.deleteOne({_id:empty.id,userId:owner.id});
  }
 });
 await test('interrupted job recovery',async()=>{const pending=await Analysis.create({userId:owner.id,repositoryId:repo.id,status:'fetching'});try{await recoverInterruptedJobs();assert.equal((await Analysis.findById(pending.id)).status,'failed')}finally{await Analysis.deleteOne({_id:pending.id,userId:owner.id})}});
}finally{if(job){await Report.deleteOne({analysisId:job.id,userId:owner.id});await Analysis.deleteOne({_id:job.id,userId:owner.id})}if(repo)await Repository.deleteOne({_id:repo.id,userId:owner.id});if(owner)await User.deleteOne({_id:owner.id});if(other)await User.deleteOne({_id:other.id});await mongoose.disconnect()}
