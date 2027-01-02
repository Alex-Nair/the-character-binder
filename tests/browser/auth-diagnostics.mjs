// Do not print browser exceptions, page text, network payloads or form values.
// Playwright call logs can include fill arguments and reset-link fragments.
export function classify(problem) {
  if (/too many|wait \d|rate limit/i.test(problem)) return "rate limit";
  if (/couldn't|could not|unavailable|went wrong|unable to/i.test(problem)) return "service failure";
  if (/^enter (your|a username|a password|an email)/i.test(problem)) return "missing input";
  return "validation failure";
}

export function authDiagnostics(page) {
  let responseIssue = "";
  page.on("response",response=>{
    if (response.request().method()!=="POST") return;
    if (response.status()===429) responseIssue="rate limit";
    if (response.status()>=500) responseIssue="service failure";
  });
  page.on("pageerror",()=>{responseIssue="service failure";});
  return async function expectStep(stage, action, expected, missing="expected screen absent") {
    responseIssue="";
    try {
      await action();
      await expected();
    } catch {
      if (responseIssue) throw new Error(stage+": "+responseIssue);
      let reason=missing;
      try {
        const problem=page.locator('form:visible [role=alert]:visible, form:visible [aria-invalid=true] + p:visible').first();
        if (await problem.isVisible()) reason=classify(await problem.innerText());
        else if (await page.locator('form:visible input:required:not([name=code])').evaluateAll(fields=>fields.some(i=>i.validity.valueMissing)))
          reason="missing input";
      } catch { /* The page may already have navigated. */ }
      throw new Error(stage+": "+reason);
    }
  };
}
