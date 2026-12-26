const { test, expect } = require("@playwright/test");

test("sign in keeps the token out of page scripts, then sign out", async ({
  page,
}) => {
  await page.goto("/dashboard");
  await page.getByLabel("Admin token").fill("wrong");
  await page.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByText("Wrong token.")).toBeVisible();
  await page.getByLabel("Admin token").fill("e2e");
  await page.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  expect(
    await page.evaluate(() => document.cookie + JSON.stringify(sessionStorage)),
  ).not.toContain("e2e");
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByLabel("Admin token")).toBeVisible();
});
