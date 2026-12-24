import { expect, test } from "@playwright/test";

test("unauthenticated / shows the landing with Request access and Log in links", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);

  await expect(
    page.getByRole("banner").getByRole("link", { name: "Monolith home" }),
  ).toBeVisible();
  await expect(
    page.getByRole("banner").getByRole("link", { name: "Request access" }),
  ).toHaveAttribute("href", "/signup");
  await expect(
    page.getByRole("banner").getByRole("link", { name: "Log in" }),
  ).toHaveAttribute("href", "/login");

  await page
    .getByRole("banner")
    .getByRole("link", { name: "Request access" })
    .click();
  await expect(page).toHaveURL(/\/signup$/);
  await expect(
    page.getByRole("main").getByText("Create your account"),
  ).toBeVisible();
});

test("landing Log in navigates to the sign-in form", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("banner").getByRole("link", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("main").getByText("Welcome back")).toBeVisible();
});

test("unauthenticated /landing shows the splash entry points (proxy lets it through)", async ({
  page,
}) => {
  await page.goto("/landing");
  await expect(page).toHaveURL(/\/landing$/);
  await expect(
    page.getByRole("banner").getByRole("link", { name: "Monolith home" }),
  ).toBeVisible();
  await expect(
    page.getByRole("banner").getByRole("link", { name: "Request access" }),
  ).toHaveAttribute("href", "/signup");
});

test("/login shows the sign-in form", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("main").getByText("Welcome back")).toBeVisible();
  const form = page.getByRole("main");
  await expect(form.getByLabel(/email/i)).toBeVisible();
  await expect(form.getByLabel("Password", { exact: true })).toBeVisible();
  await expect(form.getByRole("button", { name: /sign in/i })).toBeVisible();
});

test("/signup shows the create-account form", async ({ page }) => {
  await page.goto("/signup");
  await expect(
    page.getByRole("main").getByText("Create your account"),
  ).toBeVisible();
  const form = page.getByRole("main");
  await expect(form.getByLabel("Organization name")).toBeVisible();
  await expect(form.getByLabel(/email/i)).toBeVisible();
  await expect(
    form.getByRole("button", { name: /create account/i }),
  ).toBeVisible();
});
