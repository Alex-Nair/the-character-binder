// Loaded only by the disposable Next server. Never deliver real messages.
const { appendFileSync } = process.getBuiltinModule("fs");
const original = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input.url ?? input);
  if (url.hostname === "api.resend.com") {
    const body = await new Request(input,init).json();
    appendFileSync(process.env.BINDER_TEST_MAIL, JSON.stringify(body)+"\n",{mode:0o600});
    return Response.json({id:"local"});
  }
  if (url.hostname === "api.pwnedpasswords.com") return new Response("0".repeat(35)+":0");
  return original(input,init);
};
