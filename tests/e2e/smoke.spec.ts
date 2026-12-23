import { test, expect } from "@playwright/test";

test("landing page, demo login, chat, and eval token API work end-to-end", async ({
  page,
  request,
}) => {
  // 1. Health endpoint
  const health = await request.get("/api/health");
  expect(health.ok()).toBeTruthy();
  const healthJson = await health.json();
  expect(healthJson.database.restaurants).toBe(120);
  expect(healthJson.database.dishes).toBe(3000);

  // 2. Eval token exact contract
  const evalRes = await request.post("/api/eval/token", {
    data: {
      diet: "veg",
      allergens: ["peanuts"],
      city: "Hyderabad",
      budget: 500,
    },
  });
  expect(evalRes.ok()).toBeTruthy();
  const evalJson = await evalRes.json();
  expect(Object.keys(evalJson)).toEqual(["token"]);

  // 3. Landing page renders
  await page.goto("/");
  await expect(page.getByText("Twiggy Genie").first()).toBeVisible();
  await expect(page.getByText("POST /mcp")).toBeVisible();

  // 4. Demo login -> chat workspace
  await page.goto("/login");
  await page.getByRole("button", { name: /auto-fill/i }).click();
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await page.waitForURL("**/chat");
  await expect(page.getByText("Genie Ordering Assistant")).toBeVisible();

  // 5. Explore restaurants dashboard
  await page.goto("/dashboard");
  await expect(page.getByText("Explore Restaurants")).toBeVisible();
});
