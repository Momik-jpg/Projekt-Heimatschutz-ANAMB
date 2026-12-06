import { setTimeout as sleep } from "node:timers/promises";

export const waitForDemoOutput = async (child, getOutput) => {
  // Allow for slow cold starts on hosted Windows runners.
  const deadline = performance.now() + 20_000;
  while (performance.now() < deadline) {
    const output = getOutput();
    const address = output.match(/Lokale Demo: (http:\/\/127\.0\.0\.1:\d+)/)?.[1];
    const password = output.match(/Demo-Passwort: (\S+)/)?.[1];
    if (address && password) return { address, password };
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error("Demo stopped before reporting its address.");
    }
    await sleep(100);
  }
  throw new Error("Demo did not report a loopback address and login within 20 seconds.");
};

