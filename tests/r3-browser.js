"use strict";
const {expressionScene}=require("./expression-scene");
const {checkES3}=require("../tools/build");
const assert=require("node:assert/strict"),path=require("node:path"),vm=require("node:vm");
const {pathToFileURL}=require("node:url");
module.exports=async function checkR3(browser,trackPage){
  const scene=expressionScene(),p=await browser.newPage({viewport:{width:380,height:600}});
  trackPage(p);
  const el=id=>p.locator("#expr-"+id);
  await p.exposeFunction("testWire",script=>{
    if(!script.startsWith("AETools.run('expression"))return "ok";
    checkES3(script,"CEP query");return vm.runInContext(script,scene.ctx);
  });
  await p.addInitScript(()=>{window.__adobe_cep__={evalScript(script,callback){window.testWire(script).then(callback);}};});
  try{
    await p.goto(pathToFileURL(path.resolve("build/panel/index.html")).href);
    await p.getByRole("button",{name:"Expression Find & Replace",exact:true}).click();
    assert.equal(await el("apply").isDisabled(),true);
    await el("find").fill("Title (\\d+)");
    await el("replacement").fill("Титр $1");
    await el("regex").check();
    await el("find").focus();await p.keyboard.press("NumpadEnter");
    await p.waitForFunction(()=>document.querySelector(".expr-change,.expr-status.is-error"));
    assert.equal(await p.locator(".expr-change").count(),3,await p.locator(".expr-status").innerText());
    assert.match(await p.locator(".expr-now").first().innerText(),/Титр 01/);
    assert.equal(await p.locator(".expr-change input").last().isDisabled(),true);
    assert.equal(scene.ops.opened,0);
    await el("case").check();assert.equal(await el("apply").isDisabled(),true);
    await el("project").check();await el("preview").click();
    await p.locator(".expr-change").first().waitFor();
    assert.equal(await p.locator(".expr-change").count(),3);
    await p.screenshot({path:"build/expressions.png"});
    for(const width of [210,320,480,750]){
      await p.setViewportSize({width,height:460});
      assert.ok(await p.locator("#sheetBody").evaluate(n=>n.scrollWidth<=n.clientWidth+1),"expression width "+width);
    }
    await p.locator(".expr-change input").last().uncheck();
    await el("apply").dblclick();
    await p.waitForFunction(()=>document.querySelector(".expr-status").textContent.includes("updated"));
    assert.equal(scene.ops.opened,1);assert.equal(scene.ops.closed,1);
    assert.match(scene.a.expression,/Титр 01/);assert.match(scene.d.expression,/Title 04/);
    assert.equal(await el("apply").isDisabled(),true);
    await el("find").fill("(");await el("preview").click();
    await p.locator(".expr-status.is-error").waitFor();
    assert.equal(await el("apply").isDisabled(),true);
    await p.keyboard.press("Escape");
    await p.evaluate(()=>settings());
    await p.getByRole("radio",{name:"Русский",exact:true}).click();
    await p.getByRole("heading",{name:"Настройки · Внешний вид"}).waitFor();
    assert.equal(await p.locator("#appearance-live .icon").count(),3);
    const gap=p.getByRole("slider",{name:"Интервал между кнопками (px)"});
    await gap.evaluate(n=>{n.value="6";n.dispatchEvent(new Event("input",{bubbles:true}));});
    assert.equal(await p.locator(".save-badge").textContent(),"Просмотр…");
    await p.waitForFunction(()=>document.querySelector(".save-badge").textContent==="Сохранено");
    await gap.focus();await gap.press("Home");
    assert.equal(await p.locator(".appearance-strip").evaluate(n=>getComputedStyle(n).gap),"0px");
    await gap.dblclick();
    assert.equal(await p.locator(".appearance-strip").evaluate(n=>getComputedStyle(n).gap),"4px");
    await p.getByRole("radio",{name:"Светлая",exact:true}).click();
    await p.setViewportSize({width:800,height:720});
    await p.screenshot({path:"build/ru-settings.png"});
    for(const width of [210,340,700]){
      await p.setViewportSize({width,height:610});
      assert.ok(await p.locator("#sheetBody").evaluate(n=>n.scrollWidth<=n.clientWidth+1),"RU settings width "+width);
    }
    await p.getByRole("button",{name:"Значки",exact:true}).click();
    await p.locator('[data-ink="#78b7ff"]').click();
    assert.equal(await p.evaluate(()=>S.buttonColors[selectedIcon].ink),"#78b7ff");
    await p.getByRole("button",{name:"Сбросить цвет значка"}).click();
    assert.equal(await p.evaluate(()=>S.buttonColors[selectedIcon]?.ink),undefined);
    assert.equal(await p.evaluate(()=>SavedLibrary.alternate("ырфзу")),"shape");
    const badges=await p.evaluate(()=>SavedLibrary.badges("layers",JSON.stringify({
      layers:1,types:["solid"],stack:[{type:"adj",first:0,last:1,name:"Adjustment",label:5}],fx:0
    })));
    assert.ok(badges.includes("Adj"));
    assert.equal(await p.evaluate(()=>new Set(Object.values(SavedLibrary.typeColors)).size),9);
  }finally{await p.close();}
};
if(require.main===module){
  (async()=>{
    const b=await require("playwright-core").chromium.launch({executablePath:process.env.CHROME_PATH});
    const errors=[];
    try{
      await module.exports(b,p=>{p.setDefaultTimeout(7500);p.on("pageerror",e=>{errors.push(e.message);console.error(e);});
        p.on("console",m=>{if(m.type()==="error")console.error(m.text());});});
      assert.deepEqual(errors,[]);console.log("R3 browser checks passed");
    }finally{await b.close();}
  })().catch(e=>{console.error(e);process.exitCode=1;});
}
