import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { ALGO_SECTORS } from '../../frontend/src/data/algorithmWorldLevels.js';
import { algorithmTestSuite } from '../src/judge/algorithm-tests.ts';
import { CURRICULUM_ASSESSMENTS } from '../src/learning/curriculum-assessments.ts';
const compiler = spawnSync('g++',['--version']).status === 0;
for (const sector of ALGO_SECTORS) for (const lesson of sector.lessons) {
  test(`${lesson.id}: original starter passes every real case`, {skip:!compiler}, () => {
    const suite=algorithmTestSuite(lesson.id,lesson.starterCode);
    assert.ok(suite && suite.inputs.length>=3);
    assert.equal(CURRICULUM_ASSESSMENTS[`${sector.id}/${lesson.id}`].answer,lesson.answer);
    const dir=mkdtempSync(join(tmpdir(),'codeland-test-'));
    try {
      const cpp=join(dir,'solution.cpp'),exe=join(dir,process.platform==='win32'?'solution.exe':'solution');
      writeFileSync(cpp,suite.code);
      const build=spawnSync('g++',['-std=c++17','-O1',cpp,'-o',exe],{encoding:'utf8',timeout:30000});
      assert.equal(build.status,0,build.stderr);
      for(const input of suite.inputs){ const run=spawnSync(exe,[],{input,encoding:'utf8',timeout:2000});assert.equal(run.status,0,run.stderr);assert.equal(run.stdout.trim(),suite.expected); }
    } finally {rmSync(dir,{recursive:true,force:true});}
  });
}
test('hard-coded incorrect BFS fails real tests', {skip:!compiler},()=>{
  const suite=algorithmTestSuite('grp-bfs-traversal','int countVisited(int start,const std::vector<std::vector<int>>& graph){return 1;}');
  const dir=mkdtempSync(join(tmpdir(),'codeland-failure-'));
  try {const cpp=join(dir,'s.cpp'),exe=join(dir,'s'+(process.platform==='win32'?'.exe':''));writeFileSync(cpp,suite.code);assert.equal(spawnSync('g++',[cpp,'-o',exe],{timeout:30000}).status,0);assert.ok(suite.inputs.some(input=>spawnSync(exe,[],{input,encoding:'utf8',timeout:2000}).stdout.trim()!==suite.expected));}finally{rmSync(dir,{recursive:true,force:true});}
});
test('unrecognized/custom lesson never gets a legacy test harness',()=>assert.equal(algorithmTestSuite('new-custom-lesson',''),null));
import { algorithmSampleCode } from '../../frontend/src/services/algorithmSample.js';
test('all 10 original Run examples compile and execute', {skip:!compiler},()=>{
  const dir=mkdtempSync(join(tmpdir(),'codeland-samples-'));
  try {for(const sector of ALGO_SECTORS)for(const lesson of sector.lessons){
    const cpp=join(dir,lesson.id+'.cpp'),exe=join(dir,lesson.id+(process.platform==='win32'?'.exe':''));
    writeFileSync(cpp,algorithmSampleCode(lesson.id,lesson.starterCode));
    const build=spawnSync('g++',['-std=c++17',cpp,'-o',exe],{encoding:'utf8',timeout:30000});assert.equal(build.status,0,build.stderr);
    const run=spawnSync(exe,[],{encoding:'utf8',timeout:2000});assert.equal(run.status,0,run.stderr);assert.ok(run.stdout.trim());
  }}finally{rmSync(dir,{recursive:true,force:true});}
});
