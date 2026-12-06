import { expect, test } from "@playwright/test";

test("a slow decision only disables its own case controls", async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.clock.setFixedTime(new Date("2026-06-25T12:00:00Z"));
  const cases = ["A", "B"].map((name) => ({
    id: `PENDING-${name}`,
    municipality: "Aarau",
    publicationDate: "2026-06-23",
    workflowStatus: "new",
    isRead: true,
    description: `Synthetisches Gesuch ${name}`,
    assignee: "",
    note: ""
  }));
  await page.route("**/api/applications", (route) => route.fulfill({ json: { items: cases } }));

  const writes = new Map();
  const releases = new Map();
  const hold = (id) => new Promise((resolve) => releases.set(id, resolve));
  const releaseA = hold(cases[0].id);
  const releaseB = hold(cases[1].id);
  for (const [index, item] of cases.entries()) {
    await page.route(`**/api/applications/${item.id}`, async (route) => {
      if (route.request().method() !== "PATCH") return route.fulfill({ json: item });
      const changes = route.request().postDataJSON();
      writes.set(item.id, changes);
      await (index === 0 ? releaseA : releaseB);
      return route.fulfill({ json: { ...item, ...changes } });
    });
    await page.route(`**/api/applications/${item.id}/comments`, (route) => route.fulfill({ json: { items: [] } }));
  }

  const save = page.locator("#saveBtn");
  const clear = page.locator("#clearBtn");
  const note = page.getByRole("textbox", { name: "Interne Notiz" });
  const caseA = page.getByRole("button", { name: /Fall PENDING-A.*öffnen/ });
  const caseB = page.getByRole("button", { name: /Fall PENDING-B.*öffnen/ });
  try {
    await page.goto("/");
    await page.locator("#loginUsername").fill("master");
    await page.locator("#loginPassword").fill("E2ETestMaster123!");
    await page.locator("#loginButton").click();

    await caseA.click();
    await note.fill("Prüfung zu A");
    await save.click();
    await expect.poll(() => writes.get("PENDING-A")?.note).toBe("Prüfung zu A");
    await expect(save).toBeDisabled();

    await caseB.click();
    await expect(save).toBeEnabled();
    await expect(clear).toBeEnabled();
    await note.fill("Abschluss zu B");
    await clear.click();
    await expect.poll(() => writes.get("PENDING-B")?.workflowStatus).toBe("cleared");
    await expect(save).toBeDisabled();
    await expect(clear).toBeDisabled();

    releases.get("PENDING-A")();
    await expect(page.locator("#toast")).toContainText("PENDING-A");
    await expect(save).toBeDisabled();
    await expect(clear).toBeDisabled();
    await expect(note).toHaveValue("Abschluss zu B");

    releases.get("PENDING-B")();
    await expect(page.locator("#toast")).toContainText("Als erledigt markiert");
    await expect(save).toBeEnabled();
    await expect(clear).toBeEnabled();
    await expect(note).toHaveValue("Abschluss zu B");
  } finally {
    for (const release of releases.values()) release();
  }
});
