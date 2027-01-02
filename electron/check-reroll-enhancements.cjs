const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
module.exports=async({window:win,frame,cacheRoot,select,fill,click,settled})=>{
 const web=win.webContents,js=s=>frame.executeJavaScript(s),report={};
 // Real focus/hover checks need a normal renderer window, not an offscreen one.
 if(process.env.NIKKE_QA_HIDDEN!=='1'){win.show();win.focus();web.focus()}
 await delay(150);
 await web.executeJavaScript("document.querySelector('#panel-equipment-reroll iframe').focus()");
 const line=(stat='空词条',tier=0,flagged=false)=>({stat,tier,flagged,forceKeep:false});
 assert.equal(await js("document.querySelector('.key-switch span').textContent"),'允许使用自订秘钥')
 assert.equal(await js("document.querySelector('#resource-strategy').getAttribute('role')"),'switch')
 assert.equal(await js("!!document.querySelector('.resource-controls details')"),false);report.labelsAndRemovedDisclosure=true;
 assert.equal(await js("!!document.querySelector('#calculation-rule')"),false)
 assert.match(await js("document.querySelector('#calculation-rule-help').textContent"),/首次改造.*11 阶.*空栏/)
 report.characterRuleDescription=true
 const visible=()=>js("getComputedStyle(document.querySelector('#key-threshold-help')).display!=='none'");
 await js("document.querySelector('.help-icon').focus()");assert.equal(await visible(),true,JSON.stringify(await js("({active:document.activeElement?.outerHTML,button:document.querySelector('.help-icon').outerHTML,help:document.querySelector('#key-threshold-help').outerHTML,match:document.querySelector('.resource-controls').matches(':has(.help-icon:focus)'),style:getComputedStyle(document.querySelector('#key-threshold-help')).display})")));
 assert.equal(await js("document.querySelector('.help-icon').getAttribute('aria-describedby')"),'key-threshold-help');
 await js("document.querySelector('.help-icon').blur()");assert.equal(await visible(),false);report.focusHelp=true;
 // Focus help is deterministic; OS cursor hover is not a split-entry dependency.
 assert.equal(await js("document.querySelector('#resource-strategy').checked"),true);
 assert.equal(await js("document.querySelector('#key-character-targets').hidden"),false);
 assert.equal(await js("document.querySelector('#global-target-mode').hidden"),true);
 for(let i=0;i<4;i++)await fill(`[data-equipment-index="${i}"] .equipment-current-rows`,[line('攻击力增加',1),line('优越代码伤害增加',1),line()]);
 await js("for(const e of document.querySelectorAll('.equipment-skip-input'))e.checked=false;for(const e of document.querySelectorAll('.character-target-stat'))e.value='空词条';const r=document.querySelector('.character-target-row');r.querySelector('select').value='攻击力增加';r.querySelector('input').value='5';r.querySelector('input').dispatchEvent(new Event('input',{bubbles:true}))");
 await click('#calculate');await settled();
 assert.equal(await js("document.querySelector('#message').textContent"),'');
 const text=await js("document.querySelector('#resource-result').innerText");assert.match(text,/单目标/);assert.doesNotMatch(text,/近似/);assert.match(text,/腿部/);assert.match(text,/4 \/ 5 阶/)
 assert.equal(await js("document.querySelectorAll('.character-gear-plan .wash-forecast').length"),4)
 assert.match(text,/100%/);report.characterWorker=true;
 // Layout QA across both themes, wide and narrow; help is in normal document flow.
 for(const theme of ['light','dark']) {
  await js(`document.documentElement.dataset.theme='${theme}';document.querySelector('.help-icon').blur();document.querySelector('.help-icon').focus()`);
  await js("document.querySelector('.resource-controls').scrollIntoView({block:'center'})");await delay(80);
  const layout=await js("(()=>{const t=document.querySelector('#key-threshold-help').getBoundingClientRect(),s=document.querySelector('#resource-strategy').getBoundingClientRect(),b=document.querySelector('#calculate').getBoundingClientRect();const overlaps=r=>!(t.bottom<=r.top||t.top>=r.bottom||t.right<=r.left||t.left>=r.right);return {overflow:document.documentElement.scrollWidth>innerWidth,covered:overlaps(s)||overlaps(b),visible:getComputedStyle(document.querySelector('#key-threshold-help')).display!=='none'}})()");
  assert.deepEqual(layout,{overflow:false,covered:false,visible:true});
  fs.writeFileSync(path.join(cacheRoot,`reroll-enhancement-${theme}.png`),(await web.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());
 }
 await web.executeJavaScript("document.querySelector('#panel-equipment-reroll iframe').style.width='390px'");await delay(100);
 await js("document.querySelector('.help-icon').focus();document.querySelector('.help-icon').scrollIntoView({block:'center'})");await delay(80);
 assert.equal(await js("document.documentElement.scrollWidth>innerWidth"),false);assert.equal(await visible(),true);
 assert.equal(await js("(()=>{const t=document.querySelector('#key-threshold-help').getBoundingClientRect(),s=document.querySelector('#resource-strategy').getBoundingClientRect(),b=document.querySelector('#calculate').getBoundingClientRect();const overlap=r=>!(t.bottom<=r.top||t.top>=r.bottom||t.right<=r.left||t.left>=r.right);return overlap(s)||overlap(b)})()"),false);
 fs.writeFileSync(path.join(cacheRoot,'reroll-enhancement-narrow.png'),(await web.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG());
 await web.executeJavaScript("document.querySelector('#panel-equipment-reroll iframe').style.width='100%'");await js("document.documentElement.dataset.theme='light';document.querySelector('.help-icon').blur()");report.themesNarrowNoOverlap=true;
 await js("document.querySelector('#key-character-targets').scrollIntoView({block:'center'})");await delay(80);
 fs.writeFileSync(path.join(cacheRoot,'reroll-character-targets.png'),(await web.capturePage()).toPNG());
 await select('.character-target-total','6');assert.equal(await js("document.querySelector('#resource-result').hidden"),true);report.characterInvalidation=true;
 await select('.character-target-row:nth-child(2) .character-target-stat','优越代码伤害增加')
 await select('.character-target-row:nth-child(2) .character-target-total','5')
 await click('#calculate');await settled()
 assert.match(await js("document.querySelector('#resource-result').innerText"),/近似估算/)
 assert.equal(await js("document.querySelector('#calculation-mode').value"),'dynamic')
 report.multiGoalApproximation=true
 await js("document.querySelector('.equipment-skip-input').checked=true");await click('#calculate');await settled();assert.match(await js("document.querySelector('#message').textContent"),/不跑/);await js("document.querySelector('.equipment-skip-input').checked=false");report.skipGuard=true;
 await js("document.querySelector('#calculate').click();document.querySelector('#strategy-cancel').click()");await settled();assert.match(await js("document.querySelector('#message').textContent"),/取消/);report.characterCancel=true;
 assert.equal(await js("document.querySelector('#resource-strategy').checked"),true);report.keyStrategyRetained=true;
 return report;
};
