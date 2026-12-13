'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {crc32,deflateSync}=require('node:zlib');
const {matrix,difference,validMeasurement,expectedParts}=require('../windows/style-evidence');
function fixturePng(raw,width=2,height=2) {
  const u32=n=>{const data=Buffer.alloc(4);data.writeUInt32BE(n);return data;};
  const chunk=(type,bytes)=>{
    const body=Buffer.concat([Buffer.from(type),bytes]);
    return Buffer.concat([u32(bytes.length),body,u32(crc32(body))]);
  };
  const header=Buffer.concat([u32(width),u32(height),Buffer.from([8,2,0,0,0])]);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(Buffer.from(raw))),chunk('IEND',Buffer.alloc(0))]);
}
test('Windows visual comparison finds a single changed pixel independently of PNG scanline filters',()=>{
  const plain=fixturePng([0,10,12,14,12,14,16, 0,14,16,18,16,18,20]);
  const up=fixturePng([1,10,12,14,2,2,2, 2,4,4,4,4,4,4]);
  const average=fixturePng([3,10,12,14,7,8,9, 3,9,10,11,3,3,3]);
  const paeth=fixturePng([4,10,12,14,2,2,2, 4,4,4,4,2,2,2]);
  for (const alternate of [plain,up,average,paeth]) {
    assert.deepEqual(difference(plain,alternate),{changed:0,bounds:null});
  }
  const slight=fixturePng([0,10,12,14,12,14,16, 0,14,16,18,16,19,20]);
  const detail={examples:[]};
  assert.deepEqual(difference(plain,slight,detail),{changed:1,bounds:[1,1,1,1]});
  assert.deepEqual(detail,{examples:[[1,1,1]],maxChannel:1});
  assert.throws(()=>difference(plain,Buffer.from('not an image')));
});
test('Windows reference views require each visible control, 16 computed properties and the correct scale',()=>{
  assert.equal(matrix.length,54);
  assert.equal(new Set(matrix.map(v=>v.base)).size,matrix.length);
  for (const item of matrix) {
    const {scene,theme,scale}=item;
    const parts=Object.fromEntries(expectedParts(scene).map(id=>[id,{rect:[3,5,75,28],css:Array(16).fill('auto')}]));
    const sample={exit:0,metrics:{scene,theme,scale,ready:true,viewport:[1440,960],parts,themeColors:['rgb(1, 2, 3)','rgb(5, 6, 7)']},
      image:{width:1440*scale,height:960*scale,sha256:'b'.repeat(64)}};
    assert.equal(validMeasurement(sample,item),true);
    for (const change of [
      s=>{s.exit=1;},s=>{s.metrics.ready=false;},s=>{s.image.width--;},s=>{s.metrics.scale+=.25;},
      s=>{delete s.metrics.parts.badge;},s=>{s.metrics.parts['token-amount'].css.pop();},
      s=>{s.metrics.parts['badge-pct-val'].rect[0]=1439;},s=>{s.metrics.parts['badge-speed'].rect[2]=0;},
    ]) {
      const invalid=structuredClone(sample);
      change(invalid);
      assert.equal(validMeasurement(invalid,item),false);
    }
  }
});

test('Windows platform text policy cannot hide a change outside the two exact CLI labels',()=>{
  const {labelDifference}=require('../windows/style-evidence');
  const item={scene:'settings',scale:1.5};
  const upstream={text:'⌨️ agy CLI 地区解锁',rect:[100,200,225,215],css:Array(6).fill('a')};
  const windows={...upstream,text:'⌨️ agy CLI / VS Code',rect:[100,200,236,215]};
  const delta={changed:223,bounds:[215,302,346,322]};
  assert.equal(labelDifference(item,upstream,windows,delta),true);
  for (const bad of [{text:'other'},{css:[]},{rect:[101,200,236,215]},{rect:[100,200,800,215]}]) {
    assert.equal(labelDifference(item,upstream,{...windows,...bad},delta),false);
  }
  assert.equal(labelDifference({...item,scene:'context'},upstream,windows,delta),false);
  for (const bounds of [[100,302,346,322],[215,280,346,322],[215,302,380,322],[215,302,346,334]]) {
    assert.equal(labelDifference(item,upstream,windows,{...delta,bounds}),false);
  }
});

test('The Windows-only strip and current account require every interaction and readable controls',()=>{
  const {platformSteps}=require('../windows/style-evidence');
  assert.equal(platformSteps.length,19);
  const item={scene:'platform',theme:'dark',scale:1.5};
  const parts=Object.fromEntries(expectedParts(item.scene).map(id=>[id,{rect:[10,20,30,40],css:Array(16).fill('auto')}]));
  const accepted={exit:0,image:{width:2160,height:1440,sha256:'d'.repeat(64)},
    metrics:{...item,viewport:[1440,960],parts,ready:true,controls:[...platformSteps],
      navColor:'rgb(15, 15, 15)',accountColor:'rgba(24, 24, 27, 0.96)'}};
  assert.equal(validMeasurement(accepted,item),true);
  for (let i=0;i<platformSteps.length;i++) {
    const broken=structuredClone(accepted);
    broken.metrics.controls.splice(i,1);
    assert.equal(validMeasurement(broken,item),false);
  }
  for (const id of ['tab-nav','tab-1','new-window','accounts-popover','acc-current-email','acc-btn-refresh']) {
    const broken=structuredClone(accepted);
    delete broken.metrics.parts[id];
    assert.equal(validMeasurement(broken,item),false);
  }
  accepted.metrics.navColor='rgba(0, 0, 0, 0)';
  assert.equal(validMeasurement(accepted,item),false);
});


test('A later visual match cannot override the initial image, missing observations or an invalid digest',()=>{
  const {imageRecord}=require('../windows/layout-evidence');
  const {fixedSeries}=require('../windows/style-evidence');
  const item={scene:'context',theme:'light',scale:1};
  const bytes=fixturePng(Buffer.alloc((1440*3+1)*960),1440,960);
  const parts=Object.fromEntries(expectedParts(item.scene).map(id=>[id,{rect:[3,5,75,28],css:Array(16).fill('auto')}]));
  const side=()=>({series:Array.from({length:4},(_,index)=>({bytes,sample:{
    index,elapsedMs:100+175*index,captured:true,image:imageRecord(bytes),
    metrics:{...item,ready:true,viewport:[1440,960],parts:structuredClone(parts)}
  }}))});
  const a=side(),b=side();
  assert.equal(fixedSeries(item,a,b).exact,true);
  b.series[0].sample.metrics.parts.badge.rect[0]++;
  const early=fixedSeries(item,a,b);
  assert.equal(early.exact,false);
  assert.equal(early.stable,true);
  assert.equal(early.observations[0].passed,false);
  b.series[3].sample.image.sha256='0'.repeat(64);
  assert.equal(fixedSeries(item,a,b).stable,false);
  const both=side();
  both.series[2].sample.metrics.parts.badge.rect[0]++;
  const unstable=fixedSeries(item,both,both);
  assert.equal(unstable.observations.every(r=>r.passed),true);
  assert.equal(unstable.exact,false);
  b.series[2].sample.index=1;
  assert.throws(()=>fixedSeries(item,a,b),/Incomplete/);
  a.series.pop();
  assert.throws(()=>fixedSeries(item,a,side()),/Incomplete/);
});
