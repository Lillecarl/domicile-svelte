// A lock screen that listens to the light and calls it over and over while
// locked, and keeps each answer for the test to read once the desk is open.
export const Shell = (root, domicile) => {
  const answers = [];
  const heard = [];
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
  // The light's signals, on a match that starts while locked.
  const listen = async (sender) => {
    const started = await domicile.dbus.match({ bus: SYSTEM, sender, interface: "net.example.Light1" });
    const answer = started.match({
      Ok: ({ items }) => {
        // `item` is absent where signals were missed.
        const write = ({ item }) => void heard.push(item?.member ?? "missed");
        void items.pipeTo(new WritableStream({ write }));
        return { ok: true };
      },
      Err: (error) => ({ err: String(error.message ?? error) }),
    });
    answers.push({ member: `match ${sender}`, locked: domicile.session.locked, ...answer });
  };
  const battery = () =>
    domicile.dbus.call({
      bus: SYSTEM,
      destination: "org.freedesktop.UPower",
      path: "/org/freedesktop/UPower/devices/DisplayDevice",
      interface: "org.freedesktop.DBus.Properties",
      member: "GetAll",
      signature: "s",
      body: ["org.freedesktop.UPower.Device"],
    });
  // What a rule that never ends costs: a readout's time meanwhile, and how
  // long until a rule's call is made again.
  const outage = async () => {
    // The first one starts UPower, which takes a second.
    await battery();
    const started = performance.now();
    const since = () => Math.round(performance.now() - started);
    const loop = call("Loop", "", []);
    await sleep(300);
    const asked = since();
    const read = await battery();
    const readout = { ok: read.isOk(), ms: since() - asked };
    await loop;
    while (domicile.session.locked && !(await call("Set", "b", [true]))) await sleep(200);
    globalThis.testCost = { readout, back: since(), locked: domicile.session.locked };
  };
  globalThis.testCall = call;
  globalThis.testHeard = () => heard;
  globalThis.testAnswers = () => answers;
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  let watching = false;
  domicile.session.on("lockchange", async () => {
    if (domicile.session.locked !== true || watching) return;
    watching = true;
    form.passphrase.focus();
    if (globalThis.testOutage) {
      await outage();
      watching = false;
      return;
    }
    await listen("net.example.Light");
    await listen("net.example.Other");
    await call("Set", "b", [false]);
    await call("Throw", "", []);
    // Refused until the light is armed, made while it is, refused after.
    while (domicile.session.locked && !(await call("Set", "b", [true]))) await sleep(200);
    while (domicile.session.locked && (await call("Set", "b", [true]))) await sleep(200);
    if (domicile.session.locked) await call("Loop", "", []);
    watching = false;
  });
};
