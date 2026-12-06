import { setTimeout as sleep } from "node:timers/promises";

export const waitForDemoOutput = async (child, getOutput) => {
  for (let attempt = 0; attempt < 80; attempt++) {
    const output = getOutput();
    const address = output.match(/Lokale Demo: (http:\/\/127\.0\.0\.1:\d+)/)?.[1];
    const password = output.match(/Demo-Passwort: (\S+)/)?.[1];
    if (address && password) return { address, password };
    if (child.exitCode !== null) throw new Error("Demo stopped before reporting its address.");
    await sleep(100);
  }
  throw new Error("Demo did not report a loopback address and login.");
};

