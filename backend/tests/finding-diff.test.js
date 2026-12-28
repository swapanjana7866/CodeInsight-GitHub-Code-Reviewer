import test from 'node:test';
import assert from 'node:assert/strict';
import {compareFindings} from '../src/services/findingDiff.service.js';

const finding = {ruleId:'sample', filePath:'src/example.js', category:'quality', description:'Sample finding', severity:'low', line:1};

test('matches moved findings once and counts surplus duplicates', () => {
  assert.deepEqual(compareFindings([finding, finding], [{...finding, line:9}]).map(x => x.status), ['unchanged', 'resolved']);
});

test('marks unmatched findings uncertain under incomplete coverage', () => {
  assert.deepEqual(compareFindings([finding], [{...finding, ruleId:'other'}], {incomplete:true}).map(x => x.status), ['uncertain', 'uncertain']);
});

test('informational to low severity is an increase',()=>{
 const prior={ruleId:'fixture',filePath:'example.js',description:'Fixture',severity:'informational'};
 const current={...prior,severity:'low'};
 assert.equal(compareFindings([prior],[current])[0].status,'severity_increased');
 assert.equal(compareFindings([current],[prior])[0].status,'severity_decreased');
});
