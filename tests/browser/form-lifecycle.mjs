import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

export async function formLifecycle(browser,origin) {
  for (const path of ["/login","/login/reset","/signup"]) {
    const page=await browser.newPage({baseURL:origin});
    const gate=Promise.withResolvers();
    await page.route("**/*",async route=>{
      if(route.request().resourceType()==="script") await gate.promise;
      await route.continue();
    });
    const form=page.locator("form:visible").filter({has:page.locator("input[autocomplete]")}).first();
    try {
      await page.goto(path,{waitUntil:"commit"});
      const inputs=form.locator("input");
      await inputs.first().waitFor();
      const synthetic=randomBytes(18).toString("hex");
      // Simulate a password manager populating DOM properties without React events.
      await inputs.evaluateAll((fields,value)=>{
        for(const input of fields) input.value=value;
        fields[0].form.addEventListener("reset",()=>{document.body.dataset.wasReset="yes";});
      },synthetic);
      // Exercise actual key events as well as no-event credential filling.
      await inputs.first().focus();
      await page.keyboard.press("End");
      await page.keyboard.type("z");
      assert.ok(await form.locator('button[type=submit]').isDisabled(),path+" allowed pre-hydration submit");
      gate.resolve();
      await page.waitForLoadState("load");
      await page.waitForFunction(()=>document.body.dataset.wasReset || document.querySelector('form[data-ready=true]'));
      assert.ok(await inputs.evaluateAll((fields,value)=>fields.length>0 && fields.every((i,n)=>i.value===(n===0?value+"z":value)),synthetic),path+" lost values at hydration");
      assert.equal(await page.locator("body").getAttribute("data-was-reset"),null,path+" reset at hydration");
      assert.equal(await form.getAttribute("data-ready"),"true");
      if(path==="/login"){
        await form.getByRole("link",{name:"here"}).click();
        await page.waitForURL(origin+"/login/reset");
        await page.locator('form[data-ready=true]:visible input[name=email]').fill("test@example.org");
        await page.goBack();
        await page.locator('form[data-ready=true]:visible input[name=username]').waitFor();
        assert.ok(await inputs.evaluateAll(fields=>fields.every(i=>!i.value)),"back retained credentials");
        await page.goForward();
        const email=page.locator('form[data-ready=true]:visible input[name=email]');
        await email.waitFor();
        assert.ok(!(await email.inputValue()),"forward retained recovery email");
      }
      if(path==="/signup"){
        await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent("pagehide",{persisted:true})));
        assert.ok(await inputs.evaluateAll(fields=>fields.every(i=>!i.value)),"pagehide retained credentials");
        await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true})));
        await form.locator('button[type=submit]').click();
        await form.locator('[aria-invalid=true]').first().waitFor();
      }
      console.log("PASS delayed scripts, early autofill and lifecycle",path);
    } finally {
      gate.resolve();
      await page.close();
    }
  }
}