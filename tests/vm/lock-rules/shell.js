// A lock screen that calls the light over and over while locked, and keeps
// each answer for the test to read once the desk is open again.
export const Shell = (root, domicile) => {
  const answers = [];
  const SYSTEM = 1;
  root.innerHTML = `<button id="lock">Lock</button>
    <form style="font-size: 40px"><p>Desk</p><input name="passphrase" type="password"></form>`;
  const form = root.querySelector("form");
  const call = async (member, signature, body) => {
    const started = performance.now();
    const answered = await domicile.dbus.call({
      bus: SYSTEM,
      destination: "net.example.Light",
      path: "/net/example/Light",
      interface: "net.example.Light1",
      member,
      signature,
      body,
    });
    const answer = answered.match({
      Ok: (values) => ({ ok: values }),
      Err: (error) => ({ err: String(error.message ?? error) }),
    });
    answers.push({ member, locked: domicile.session.locked, ms: Math.round(performance.now() - started), ...answer });
    return answer.ok !== undefined;
  };
  root.querySelector("#lock").addEventListener("click", () => domicile.session.lock());
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    domicile.session.unlock(form.passphrase.value);
    form.reset();
  });
  globalThis.testCall = call;
  globalThis.testAnswers = () => answers;
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  let watching = false;
  domicile.session.on("lockchange", async () => {
    if (domicile.session.locked !== true || watching) return;
    watching = true;
    form.passphrase.focus();
    await call("Set", "b", [false]);
    await call("Throw", "", []);
    // Refused until the light is armed, made while it is, refused after.
    while (domicile.session.locked && !(await call("Set", "b", [true]))) await sleep(200);
    while (domicile.session.locked && (await call("Set", "b", [true]))) await sleep(200);
    if (domicile.session.locked) await call("Loop", "", []);
    watching = false;
  });
};
