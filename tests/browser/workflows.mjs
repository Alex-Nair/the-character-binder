import { authDiagnostics } from "./auth-diagnostics.mjs";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";

export async function workflows(browser,origin,db,dir){
  const page=await browser.newPage({baseURL:origin});
  page.setDefaultTimeout(30000);
  const expectStep=authDiagnostics(page);
  const go=async path=>{
    const route=path.split("#")[0];
    await expectStep(route,()=>page.goto(path,{timeout:90000}),async()=>{
      if (["/login","/login/reset","/passwordreset","/signup"].includes(route))
        await page.locator('form[data-ready=true]:visible').waitFor();
    },"page or form not ready");
  };
  const click=name=>page.getByRole("button",{name,exact:true}).click();
  const field=name=>page.locator('input[name="'+name+'"]');
  const fill=(name,value)=>expectStep("field "+name,()=>field(name).fill(value),async()=>{
    assert.ok(await field(name).inputValue()===value);
  },"missing input");
  const submit=()=>page.locator('form[data-ready=true]:visible button[type=submit]').click();
  const challenge=(stage,action=submit)=>expectStep(stage,action,()=>field("code").waitFor(),"challenge absent");
  const email="qa@example.org", username="QAPlayer";
  let password=randomBytes(24).toString("hex"), cursor=0;
  async function mail(pattern){
    const rows=(await readFile(dir+"/mail.jsonl","utf8")).trim().split("\n");
    let message;
    try {
      message=rows.slice(cursor).map(line=>JSON.parse(line)).find(m=>m.to.includes(email)&&pattern.test(m.text));
    } catch {
      throw new Error("Mock mailbox: malformed response");
    }
    assert.ok(message,"Mock mailbox: expected challenge absent");
    cursor=rows.length;
    return message.text.match(pattern)[1];
  }
  async function verify(){
    await field("code").waitFor();
    await fill("code",await mail(/Use (\d{6}) to/));
    await expectStep("code verification",()=>click("Verify email"),()=>field("code").waitFor({state:"hidden"}));
  }
  async function logout(){
    await go("/account");
    await click("Logout");
    await click("Confirm");
    await page.waitForURL(origin+"/");
  }
  async function login(){
    await go("/login");
    await fill("username",username);
    await fill("password",password);
    await challenge("MFA login");
    assert.equal((await db.$client.query("select 1 from sessions join users on users.id=sessions.user_id where users.email=$1",[email])).rowCount,0);
    await verify();
    await page.waitForURL(origin+"/");
  }
  // Owner exists in this disposable database and uses password-only login.
  await go("/login");
  await fill("username","Owner");
  await fill("password",randomBytes(24).toString("hex"));
  await expectStep("confirmed password rejection",submit,()=>page.getByText("Invalid input credentials.",{exact:true}).waitFor());
  assert.equal((await db.$client.query("select outcome from auth_audit where action='login' order by id desc limit 1")).rows[0].outcome,"invalid");
  await go("/signup");
  await fill("username",username);
  await fill("email",email);
  await fill("password",password);
  await challenge("signup");
  await verify();
  await page.waitForURL(origin+"/");
  console.log("PASS signup and mailbox verification");
  await go("/account");
  const factor=page.getByRole("checkbox",{name:"Email two-step login"});
  await factor.click();
  await fill("current",password);
  await challenge("MFA enrollment",()=>click("Yes, send code"));
  await verify();
  await page.getByRole("checkbox",{name:"Email two-step login",checked:true}).waitFor();
  await logout();
  await login();
  console.log("PASS MFA enrollment, logout and login");
  await logout();
  await go("/login/reset");
  await fill("email",email);
  await expectStep("recovery: Check your email",submit,()=>page.getByText("Check your email",{exact:true}).waitFor());
  await go("/passwordreset"+await mail(/(#k=[\w-]+)/));
  password=randomBytes(24).toString("hex");
  await fill("password",password);
  assert.ok(page.url()===origin+"/passwordreset","reset fragment was not removed");
  await fill("confirm",password);
  await expectStep("recovery: Password successfully changed",submit,()=>page.getByText("Password successfully changed",{exact:true}).waitFor());
  await login();
  console.log("PASS recovery followed by MFA login");

  await go("/blueprints");
  await click("New Blueprint");
  await fill("name","Adventure");
  await click("Create");
  await page.waitForURL(/\/blueprints\/\d+/);
  await page.waitForFunction(()=>document.title==="Adventure");
  await go("/characters");
  await click("New Character");
  await page.locator('select[name=blueprintId]').selectOption({label:"Adventure"});
  await fill("name","Hero");
  await click("Create");
  await page.waitForURL(/\/characters\/\d+/);
  await page.waitForFunction(()=>document.title==="Hero");
  const query=statement=>db.$client.query(statement);
  const {id}= (await query("select id from users where email='qa@example.org'")).rows[0];
  assert.equal((await query("select system from sheets where name='Hero'")).rows[0].system,"Adventure");
  console.log("PASS blueprint and character creation");
  await go("/parties");
  async function party(){
    await click("Add Party");
    await fill("name","Team");
    await click("Create");
    await page.getByText("Team",{exact:true}).first().waitFor();
  }
  await party();
  await click("Edit Party");
  await fill("name","Heroes");
  await click("Save");
  await page.getByText("Heroes",{exact:true}).first().waitFor();
  await click("Add Character");
  await page.locator('select[name=character]').selectOption({label:"Hero"});
  await click("Add");
  await click("Remove Hero from party");
  await click("Remove");
  await page.getByRole("dialog").waitFor({state:"hidden"});
  assert.equal((await query("select * from character_party_links")).rowCount,0);
  await click("Edit Party");
  await click("Delete Party");
  await click("Continue");
  await fill("confirm","Heroes");
  await click("Delete");
  await page.getByText("Heroes",{exact:true}).first().waitFor({state:"hidden"});
  assert.equal((await query("select * from parties")).rowCount,0);
  await party();
  console.log("PASS party creation, edits, membership and deletion");
  await go("/account");
  await click("Delete Account");
  await click("Continue");
  await fill("username",username);
  await fill("current",password);
  await click("Confirm deletion");
  await page.waitForURL(origin+"/");
  for(const [table,column] of Object.entries({users:"id",accounts:"user_id",sessions:"user_id",sheets:"owner_id",parties:"owner_id",storage_items:"owner"}))
    assert.equal((await db.$client.query("select 1 from "+table+" where "+column+"=$1",[id])).rowCount,0,table);
  await page.close();
  console.log("PASS account and associated content deletion");
}
