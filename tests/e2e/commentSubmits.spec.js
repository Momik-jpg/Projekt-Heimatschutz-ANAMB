import { expect, test } from "@playwright/test";

test("ein langsamer Kommentar blockiert nur sein eigenes Baugesuch", async ({ page }) => {
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.clock.setFixedTime(new Date("2026-06-25T12:00:00Z"));
  const shared = {
    municipality: "Aarau", address: "Beispielweg", projectType: "Umbau",
    publicationDate: "2026-06-23", workflowStatus: "new", isRead: true
  };
  const cases = [{ ...shared, id: "DEMO-A" }, { ...shared, id: "DEMO-B" }];
  await page.route("**/api/applications", (route) => route.fulfill({ json: { items: cases } }));
  for (const item of cases) {
    await page.route(`**/api/applications/${item.id}`, (route) => route.fulfill({ json: item }));
  }
  const receivedA = Promise.withResolvers();
  const releaseA = Promise.withResolvers();
  const receivedB = Promise.withResolvers();
  const releaseB = Promise.withResolvers();
  const submissions = [];
  await page.route(/\/api\/applications\/DEMO-[AB]\/comments$/, async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { items: [] } });
    const caseId = route.request().url().includes("/DEMO-A/") ? "DEMO-A" : "DEMO-B";
    const message = route.request().postDataJSON().message;
    submissions.push([caseId, message]);
    if (caseId === "DEMO-A") {
      receivedA.resolve();
      await releaseA.promise;
    } else {
      receivedB.resolve();
      await releaseB.promise;
    }
    await route.fulfill({ status: 201, json: { ok: true } });
  });

  await page.goto("/");
  await page.locator("#loginUsername").fill("master");
  await page.locator("#loginPassword").fill("E2ETestMaster123!");
  await page.locator("#loginButton").click();

  const input = page.locator("#commentInput");
  const submit = page.locator("#commentSubmit");
  await page.locator("[data-open-application='DEMO-A']").click();
  await page.locator(".team summary").click();
  await input.fill("Fiktiver Kommentar A");
  await submit.click();
  await receivedA.promise;
  await expect(submit).toBeDisabled();

  await page.locator("[data-open-application='DEMO-B']").click();
  if (!(await input.isVisible())) await page.locator(".team summary").click();
  await expect(input).toHaveValue("");
  await expect(submit).toBeEnabled();
  const originalLabel = (await submit.textContent()).trim();
  await input.fill("Fiktiver Kommentar B");
  await submit.click();
  await receivedB.promise;
  await expect(submit).toBeDisabled();

  releaseA.resolve();
  await expect(page.locator("#toast")).toContainText("DEMO-A");
  await expect(submit).toBeDisabled();
  await expect(input).toHaveValue("Fiktiver Kommentar B");
  releaseB.resolve();
  await expect(submit).toBeEnabled();
  await expect(submit).toHaveText(originalLabel);
  await expect(input).toHaveValue("");
  expect(submissions).toEqual([["DEMO-A", "Fiktiver Kommentar A"], ["DEMO-B", "Fiktiver Kommentar B"]]);
});
