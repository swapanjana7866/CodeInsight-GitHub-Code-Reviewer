import assert from 'node:assert/strict';
import test from 'node:test';
import {pythonBatches} from '../src/services/pythonAnalysis.service.js';

test('Python batches honor the serialized request size and preserve order',()=>{
 const files=Array.from({length:25},(_,index)=>({
  path:`src/file-${index}.py`,content:'"'.repeat(200*1024)
 }));
 const batches=[...pythonBatches(files)];
 assert.ok(batches.length>1);
 assert.deepEqual(batches.flat(),files);
 for(const batch of batches) assert.ok(Buffer.byteLength(JSON.stringify({files:batch}))<=6*1024*1024);
 assert.deepEqual([...pythonBatches([])],[]);
});
