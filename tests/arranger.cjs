const assert=require('node:assert/strict')
const propose=require('../arranger.js')
const before={pattern:{bpm:90,bars:2,swing:53,vol:Array(11).fill(80),rows:Array.from({length:11},()=>[])},pads:Array(8).fill(null)}
const op=(action,row,value,beats=[],index=-1)=>({action,row,value,beats,index})
const selection={a:1,b:2,ids:['mix'],focus:'mix',st:0}
const ops=[op('bpm',-1,86),op('place',1,90,[1,3]),op('capture',3,0),op('place',3,100,[0,2]),op('stretch',3,2,[],0),op('shift_ms',1,18)]
let plan=propose(before,ops,selection,96)
assert.equal(plan.pattern.rows[3][0][2],2)
assert.equal(plan.pattern.rows[1][0][0],1+18*86/60000)
assert.equal(before.pattern.rows[3].length,0)
assert.equal(before.pads[0],null)
for(let item of [op('execute',0,0),op('place',0,100,[8]),op('volume',12,90),op('bars',0,0),op('place',3,80,[0]),op('clear',0,0,[],100),op('bpm',0,Infinity)])assert.throws(()=>propose(before,[...ops.slice(0,2),item],selection,96))
assert.equal(before.pattern.bpm,90)
console.log('Arrangement validation and isolation passed')
