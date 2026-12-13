'use strict';
// Continue the same hosted job after the early renderer artifact upload. The
// digest comes from the preceding step's outputs, never the staged directory.
const {createHash}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

function resumeRenderer({bytes,recordSha,report,task,renderer,log,manifest},prefix) {
  if (sha(bytes)!==recordSha) throw Error('Renderer record changed');
  const staged=JSON.parse(bytes.toString('utf8'));
  for (const key of ['commit','ref','run','image','platform','node','powerShell',
    'powershellSyntax','excluded','missingSuites','verifiedFeatures']) {
    if (!isDeepStrictEqual(staged[key],report[key])) throw Error('Renderer job changed: '+key);
  }
  const entry=staged.commands?.[0];
  if (!Array.isArray(staged.commands) || staged.commands.length!==(prefix?.length ?? 1) ||
      entry?.id!=='renderer' || task?.id!==entry.id || entry.kind!==task.kind ||
      !isDeepStrictEqual(entry.args,task.args) || entry.executable!=='node' ||
      entry.status!=='ok' || entry.exit!==0 || entry.error || entry.signal ||
      entry.logSha256!==sha(log) || staged.rendererBuilt!==true ||
      typeof staged.rendererCurrent!=='boolean' || staged.rendererSha256!==sha(renderer) ||
      manifest?.revision!==report.commit || manifest?.branch!==report.ref ||
      manifest?.sha256?.['payload/dist/meter-renderer.js']!==staged.rendererSha256 ||
      typeof staged.started!=='string' || !Number.isFinite(Date.parse(staged.started))) {
    throw Error('Incomplete renderer step');
  }
  if (prefix) {
    // Resume only a contiguous, complete prefix. A failed command must survive
    // the handoff. The final gate rechecks the logs, TAP cases and screenshots.
    if (prefix.at(-1)?.id!=='layout' || prefix[0]!==task || staged.finished ||
        prefix.some((expected,i)=>{
          const actual=staged.commands[i];
          return actual?.id!==expected.id || actual.kind!==expected.kind ||
            actual.executable!=='node' || !isDeepStrictEqual(actual.args,expected.args) ||
            !['ok','failed','not_run'].includes(actual.status);
        })) throw Error('Incomplete suite handoff');
    return {started:staged.started,commands:staged.commands,rendererBuilt:true,
      rendererCurrent:staged.rendererCurrent,rendererSha256:staged.rendererSha256,
      nativeSetup:staged.nativeSetup,layout:staged.layout};
  }
  // Do not import a success verdict, desktop evidence or arbitrary later steps.
  return {started:staged.started,commands:[entry],rendererBuilt:true,
    rendererCurrent:staged.rendererCurrent,rendererSha256:staged.rendererSha256};
}
module.exports={resumeRenderer};
