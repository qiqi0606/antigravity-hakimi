'use strict';

// A test file can be related to a feature without exercising its actual host
// behavior. Preserve exact names and unexecuted cases for the reviewer.
function tapCases(output) {
  const rows=[];
  const pattern=/^(not ok|ok) (\d+) - (.*?)(?:\s+# (SKIP|TODO)\b.*)?\r?$/gm;
  for (const [,result,number,title,directive] of output.matchAll(pattern)) {
    rows.push({number:Number(number),title,result:directive?.toLowerCase() || (result==='ok'?'pass':'fail')});
  }
  return rows;
}
function featureEvidence(features,commands) {
  return features.map(item=>{
    const match=commands.filter(c=>c.kind==='regression' ? item.verify_cmd.includes('test/'+c.id+'.test.js') :
      c.args?.length===1 && item.verify_cmd.split(/\s*&&\s*/).includes('node '+c.args[0]));
    return {id:item.id,declared:item.verify_cmd,scenario:item.expected||item.title,
      relatedCommands:match.map(c=>({id:c.id,exit:c.exit,status:c.status,cases:c.cases?.length || 0})),
      verified:false,needs:['source-and-behavior-comparison','live-window','independent-review']};
  });
}
module.exports={tapCases,featureEvidence};
