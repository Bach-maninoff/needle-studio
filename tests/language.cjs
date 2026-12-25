// Run with the studio venv active and playwright-core available to Node.
// Use a disposable copy so this test never touches the user's library.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {spawn} = require('node:child_process')
const {once} = require('node:events')
const {chromium} = require('playwright-core')
const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'needle-test-'))
let server, browser
async function start(){
  server = spawn(process.env.PYTHON || 'python',['-B','studio.py','--test'],{cwd:dir,stdio:['ignore','pipe','inherit']})
  return (await once(server.stdout,'data'))[0].toString().trim()
}
async function stop(){
  if(!server || server.exitCode!==null)return
  const closed=once(server,'exit')
  server.kill()
  await closed
}
async function run(){
  for(const file of fs.readdirSync(path.join(__dirname,'..')).filter(s=>/\.(py|js|css|html)$/.test(s))){
    fs.copyFileSync(path.join(__dirname,'..',file),path.join(dir,file))
  }
  const url=await start()
  browser=await chromium.launch({channel:'chrome',args:['--mute-audio','--no-proxy-server']})
  const errors=[]
  const open=async(locale,link=url)=>{
    const p=await browser.newPage({locale})
    p.setDefaultTimeout(6000)
    p.on('pageerror',e=>{console.error(e);errors.push(e.message)})
    await p.goto(link)
    await p.waitForSelector('.lane')
    return p
  }
  const zh=await open('zh-CN')
  assert.equal(await zh.textContent('#jump'),'做 Beat ↓')
  assert.equal(await zh.textContent('#language'),'English')
  await zh.close()
  const p=await open('en-US')
  const english=async()=>{
    const leftovers=await p.evaluate(()=>{
      const copy=document.documentElement.cloneNode(true)
      copy.querySelector('#language').remove()
      return copy.outerHTML.match(/[^<>]*[\u4e00-\u9fff][^<>]*/g)||[]
    })
    assert.deepEqual(leftovers,[])
    assert.equal(await p.textContent('#jump'),'Make Beat ↓')
    assert.equal(await p.textContent('#beatplay'),'▶ Play Beat')
  }
  await english()
  await p.click('#jump')
  await p.click('#beatplay')
  await p.waitForSelector('#needleLine:visible')
  const snare=p.locator('.lane[data-row="1"] .block').first()
  await snare.click()
  assert.equal(await p.inputValue('#when'),'625')
  await p.fill('#when','643')
  await p.press('#when','Enter')
  await p.waitForFunction(()=>document.querySelector('#saveState').textContent==='Saved')
  for(const width of [760,900,1130,1440]){
    await p.setViewportSize({width,height:900})
    const overflow=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('button,.ln,header,.selection,.transport,.panelhead,.seqtools,#inspector')].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+2).map(e=>[e.id||e.className||e.tagName,e.scrollWidth-e.clientWidth]))
    assert.deepEqual(overflow,[],String(width)+'px '+JSON.stringify(overflow))
  }
  const toggle=async()=>{
    await p.click('#language')
    await p.waitForSelector('#language:enabled')
  }
  await toggle()
  assert.equal(await p.textContent('#insName'),'军鼓')
  assert.equal(await p.inputValue('#when'),'643')
  await toggle()
  assert.equal(await p.textContent('#insName'),'Snare')
  assert.equal(await p.inputValue('#when'),'643')
  await p.click('#undo')
  await snare.click()
  assert.equal(await p.inputValue('#when'),'625')
  await p.click('#redo')
  await snare.click()
  assert.equal(await p.inputValue('#when'),'643')
  assert.equal(await p.textContent('#beatplay'),'■ Stop Beat')
  await p.click('#beatplay')
  for(const id of ['help','choose','clearbeat','drumsonly','assist']){
    await p.click('#'+id)
    await p.waitForSelector('dialog[open]')
    await english()
    await p.keyboard.press('Escape')
  }
  await p.route('**/assist',async route=>{
    const req=route.request().postDataJSON()
    assert.equal(req.language,'en')
    await route.fulfill({json:{reply:'Move the snare.',ops:[{action:'shift_ms',index:0,row:1,value:18,beats:[]}]}})
  })
  await p.click('#assist')
  await p.click('[data-idea]')
  assert.doesNotMatch(await p.inputValue('#idea'),/[\u4e00-\u9fff]/)
  await p.click('#askAI')
  await p.waitForSelector('#aiLog li')
  assert.match(await p.textContent('#aiLog'),/Snare/)
  await english()
  await p.keyboard.press('Escape')
  const [download]=await Promise.all([p.waitForEvent('download'),p.click('#wav')])
  const wav=fs.readFileSync(await download.path())
  assert.equal(wav.toString('ascii',0,4),'RIFF')
  assert.equal(wav.readUInt16LE(34),24)
  await p.waitForSelector('#toast:text("Exported")')
  await p.setInputFiles('#file',{name:'short.wav',mimeType:'audio/wav',buffer:Buffer.alloc(10)})
  await p.waitForSelector('#notice:text("Choose an audio file")')
  if(process.env.TEST_IMPORT){
    // Use a title matching a UI label to catch accidental translation of user data.
    await p.setInputFiles('#file',{name:'军鼓.wav',mimeType:'audio/wav',buffer:wav})
    await p.waitForSelector('#title:text("军鼓")')
    await p.waitForSelector('#split:enabled')
    assert.equal(await p.textContent('.namebtn'),'Original')
    await p.click('#split')
    await p.waitForSelector('#notice:text("Install the optional dependencies")')
    await toggle()
    assert.equal(await p.textContent('#title'),'军鼓')
    assert.equal(await p.textContent('.namebtn'),'原曲')
    await toggle()
    assert.equal(await p.textContent('#title'),'军鼓')
    assert.equal(await p.textContent('.namebtn'),'Original')
  }
  await p.close()
  await stop()
  const reopened=await open('zh-CN',await start())
  assert.equal(await reopened.textContent('#jump'),'Make Beat ↓')
  await reopened.click('#quit')
  await reopened.waitForSelector('main>h2')
  assert.match(await reopened.textContent('main'),/stopped/)
  assert.deepEqual(errors,[])
  console.log('Studio language, timing, undo, dialogs, assistant preview and restart passed')
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{
  await browser?.close()
  await stop()
  fs.rmSync(dir,{recursive:true,force:true})
})
