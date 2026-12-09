import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const refreshSource = readFileSync(new URL("../public/js/refresh.js", import.meta.url), "utf8");

test("ignores a superseded list failure but exposes a current list failure", async () => {
  const old = Promise.withResolvers();
  let requests = 0;
  const context = vm.createContext({
    state: { items: [], selectedId: null },
    latestDetailRequest: 0,
    decisionListReadStamp: () => 0,
    reconcileDecisionList: (items) => items,
    requestJson: () => {
      requests += 1;
      if (requests === 1) return old.promise;
      if (requests === 2) return Promise.resolve({ items: [{ id: "new" }] });
      return Promise.reject(new Error("current failure"));
    }
  });
  vm.runInContext(refreshSource, context);
  const before = vm.runInContext("loadApplications()", context);
  await vm.runInContext("loadApplications()", context);
  old.reject(new Error("superseded failure"));

  assert.equal(await before, null);
  assert.equal(context.state.items[0].id, "new");
  await assert.rejects(vm.runInContext("loadApplications()", context), /current failure/);
});
