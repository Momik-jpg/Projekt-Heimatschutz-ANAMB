import { expect, test } from "@playwright/test";

test("reload warns for an unsaved note or comment but not for a clean case", async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.clock.setFixedTime(new Date("2026-06-25T12:00:00Z"));
  const fixture = {
    id: "DRAFT-1", municipality: "Aarau", address: "Beispielweg",
    projectType: "Umbau", publicationDate: "2026-06-23",
    workflowStatus: "new", isRead: true, note: "", assignee: ""
  };
  await page.route("**/api/applications", (route) => route.fulfill({ json: { items: [fixture] } }));
  await page.route("**/api/applications/DRAFT-1", (route) => route.fulfill({ json: fixture }));
  await page.route("**/api/applications/DRAFT-1/comments", (route) => route.request().method() === "POST"
    ? route.fulfill({ status: 201, json: { ok: true } })
    : route.fulfill({ json: { items: [] } }));

  async function reloadExpectingWarning() {
    const appeared = page.waitForEvent("dialog", { timeout: 5000 });
    // Start an in-page reload so dismissing the dialog need not finish navigation.
    await page.evaluate(() => { setTimeout(() => location.reload(), 0); });
    const dialog = await appeared;
    expect(dialog.type()).toBe("beforeunload");
    await dialog.dismiss();
  }

  await page.goto("/");
  await page.locator("#loginUsername").fill("master");
  await page.locator("#loginPassword").fill("E2ETestMaster123!");
  await page.locator("#loginButton").click();
  const openCase = page.locator("[data-open-application='DRAFT-1']");
  await openCase.click();
  const note = page.getByRole("textbox", { name: "Interne Notiz" });
  await note.fill("Fiktiver Entwurf");
  await reloadExpectingWarning();
  await expect(note).toHaveValue("Fiktiver Entwurf");
  await note.fill("");

  await page.locator(".team summary").click();
  const comment = page.locator("#commentInput");
  await comment.fill("Fiktiver Team-Kommentar");
  await reloadExpectingWarning();
  await expect(comment).toHaveValue("Fiktiver Team-Kommentar");
  const submit = page.locator("#commentSubmit");
  await submit.click();
  await expect(submit).toBeEnabled();
  await expect(comment).toHaveValue("");

  const cleanPrompts = [];
  page.on("dialog", async (dialog) => {
    cleanPrompts.push(dialog.type());
    await dialog.accept();
  });
  await page.reload();
  await expect(openCase).toBeVisible();
  expect(cleanPrompts).toEqual([]);
});
