import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createEngine } from "../assets/engine.js";
import { PASSAGES } from "../assets/lessons.js";

const engine = createEngine(JSON.parse(readFileSync(new URL("../assets/data/table.json", import.meta.url), "utf8")));

async function ready(page) {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByRole("heading", { name: "速成練習" })).toBeVisible();
}

async function typeChar(page, ch) {
  const code = engine.primaryCode(ch);
  const index = engine.candidates(code).indexOf(ch);
  for (const letter of code) await page.keyboard.press(letter);
  for (let i = 0; i < Math.floor(index / 9); i++) await page.keyboard.press(" ");
  await page.keyboard.press(String((index % 9) + 1));
}

test.beforeEach(async ({ page }) => {
  await ready(page);
});

test("home shows the daily goal and the practice ladder", async ({ page }) => {
  await expect(page.getByText("三代速成").first()).toBeVisible();
  await expect(page.getByTestId("daily")).toHaveText("0／100");
  await expect(page.getByRole("button", { name: /單字/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /詞語/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /短文/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /60 秒挑戰/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /自訂貼上/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /本機成績/ })).toBeVisible();
});

test("character practice accepts the keyboard, on-screen keys, and the decode sheet", async ({ page }) => {
  await page.getByRole("button", { name: /單字/ }).click();
  await expect(page.getByRole("heading", { name: "單字 · 高頻" })).toBeVisible();
  await expect(page.getByTestId("target")).toHaveText("的");
  await expect(page.locator(".kb")).toBeVisible();

  await page.locator('.keycap[data-key="H"]').click();
  await expect(page.locator(".slot.filled").first()).toContainText("竹");
  await page.keyboard.press("i");
  await page.locator('.cand[data-n="9"]').click();
  await expect(page.getByTestId("target")).not.toHaveText("的");
  await expect(page.locator(".sub")).toHaveText("第 2／50 · 今日 1");

  await page.getByRole("button", { name: "拆碼" }).click();
  await expect(page.getByRole("dialog", { name: "拆碼圖解" })).toBeVisible();
  await expect(page.getByText("速成只取倉頡碼的首碼與尾碼。")).toBeVisible();
  await page.getByRole("button", { name: "關閉" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("button", { name: "字根鍵" }).click();
  await expect(page.locator(".kb")).toHaveCount(0);

  await page.getByRole("button", { name: "結束" }).click();
  await expect(page.getByRole("heading", { name: "本回合結果" })).toBeVisible();
  await expect(page.getByTestId("result-cpm")).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("sucheng.v1")));
  expect(saved.daily.count).toBe(1);
  expect(saved.sessions).toHaveLength(1);
  expect(saved.sessions[0].correct).toBe(1);

  await page.reload();
  await page.goto("/#/");
  await expect(page.getByTestId("daily")).toHaveText("1／100");
  await page.getByRole("button", { name: /本機成績/ }).click();
  await expect(page.getByRole("heading", { name: "本機成績" })).toBeVisible();
  await expect(page.getByText("最近 1 次 · 字／分（CPM）")).toBeVisible();
  await expect(page.getByText("僅此裝置")).toBeVisible();
});

test("custom text skips punctuation, then a wrong code can be retried", async ({ page }) => {
  await page.getByRole("button", { name: /自訂貼上/ }).click();
  await expect(page.getByText("標點與空白預設略過")).toBeVisible();
  const area = page.getByLabel("練習文字");
  await area.fill("去，海。");
  await page.getByRole("button", { name: "開始練習" }).click();
  await expect(page.getByTestId("target")).toHaveText("去");
  await typeChar(page, "去");
  await expect(page.getByTestId("target")).toHaveText("海");
  await typeChar(page, "海");
  await expect(page.getByRole("heading", { name: "本回合結果" })).toBeVisible();
  await expect(page.getByText("這回合沒有錯字。")).toBeVisible();

  await page.getByRole("button", { name: "再來一次" }).click();
  await expect(page.getByTestId("target")).toHaveText("去");
  await page.keyboard.press("a");
  await page.keyboard.press("1");
  await typeChar(page, "海");
  await expect(page.getByRole("heading", { name: "錯字表" })).toBeVisible();
  await expect(page.locator(".wch")).toHaveText("去");
  await page.getByRole("button", { name: "錯字再練" }).click();
  await expect(page.getByRole("heading", { name: "錯字再練" })).toBeVisible();
  await expect(page.getByTestId("target")).toHaveText("去");
});

test("show-answer reveals the code, and the 60 second clock counts down", async ({ page }) => {
  await page.getByRole("button", { name: /自訂貼上/ }).click();
  await page.getByLabel("練習文字").fill("港");
  await page.getByRole("button", { name: "開始練習" }).click();
  await page.getByRole("button", { name: "顯示答案" }).click();
  await expect(page.locator(".slot.hint").nth(0)).toContainText("水");
  await expect(page.locator(".slot.hint").nth(1)).toContainText("山");
  await expect(page.locator(".cand.target")).toHaveText(/港/);

  await page.goto("/#/");
  await page.getByRole("button", { name: /60 秒挑戰/ }).click();
  await expect(page.getByRole("heading", { name: "60 秒挑戰" })).toBeVisible();
  await expect(page.getByTestId("timer")).toHaveText("1:00");
  await expect(page.getByText("倒數結束自動進入統計")).toBeVisible();
  await expect.poll(async () => page.getByTestId("timer").innerText(), { timeout: 4000 }).not.toBe("1:00");
});

test("word mode, streak mode, and the desktop essay layout", async ({ page }) => {
  await page.getByRole("button", { name: /詞語/ }).click();
  await expect(page.getByRole("heading", { name: "詞語" })).toBeVisible();
  await expect(page.getByTestId("target")).toHaveText("香");
  await expect(page.locator(".word-ctx")).toContainText("香港");

  await page.goto("/#/");
  await page.getByRole("button", { name: /^連對/ }).click();
  await expect(page.getByRole("heading", { name: "連對" })).toBeVisible();
  await expect(page.getByText("答錯即結束")).toBeVisible();
  const target = await page.getByTestId("target").innerText();
  const wrong = engine.primaryCode(target).startsWith("A") ? "b" : "a";
  await page.keyboard.press(wrong);
  await page.keyboard.press("1");
  await expect(page.getByRole("heading", { name: "本回合結果" })).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/#/");
  await page.getByRole("button", { name: /短文/ }).click();
  await expect(page.getByTestId("passage")).toContainText("今天天氣不錯");
  await expect(page.getByText("1–9 選字", { exact: true })).toBeVisible();
  await expect(page.getByText("空白／下頁 翻頁")).toBeVisible();
  await expect(page.getByText("當前目標")).toBeVisible();
  await expect(page.locator(".side-char")).toHaveText("今");
});

test("a later short passage can be typed through to the result", async ({ page }) => {
  test.setTimeout(60_000);
  const index = PASSAGES.findIndex((text) => text.startsWith("早晨去茶餐廳"));
  const chars = [...PASSAGES[index]].filter((ch) => /\p{Script=Han}/u.test(ch));
  await page.evaluate((essayCursor) => {
    localStorage.setItem(
      "sucheng.v1",
      JSON.stringify({ settings: { essayCursor, typePunct: false } }),
    );
  }, index);
  await page.getByRole("button", { name: /短文/ }).click();
  await expect(page.getByTestId("passage")).toContainText("早晨去茶餐廳");
  await expect(page.getByTestId("target")).toHaveText("早");
  for (const ch of chars) await typeChar(page, ch);
  await expect(page.getByRole("heading", { name: "本回合結果" })).toBeVisible();
  await expect(page.getByText("這回合沒有錯字。")).toBeVisible();
  await expect(page.locator(".badge")).toHaveText("短文");
  await expect(page.locator(".statgrid em").nth(1)).toHaveText(`${chars.length}／${chars.length}`);
});

test("essay mode cycles onto a new short passage and can finish it", async ({ page }) => {
  test.setTimeout(60_000);
  const lastOriginal = PASSAGES[19];
  const firstNew = PASSAGES[20];
  const chars = [...firstNew].filter((ch) => /\p{Script=Han}/u.test(ch));
  await page.evaluate(() => {
    localStorage.setItem(
      "sucheng.v1",
      JSON.stringify({ settings: { essayCursor: 19, typePunct: false } }),
    );
  });
  await page.getByRole("button", { name: /短文/ }).click();
  await expect(page.getByTestId("passage")).toContainText(lastOriginal.slice(0, 8));
  await page.getByRole("button", { name: "結束" }).click();
  await expect(page.getByRole("heading", { name: "速成練習" })).toBeVisible();
  await page.getByRole("button", { name: /短文/ }).click();
  await expect(page.getByTestId("passage")).toContainText("放工後搭小巴回家");
  await expect(page.getByTestId("target")).toHaveText("放");
  for (const ch of chars) await typeChar(page, ch);
  await expect(page.getByRole("heading", { name: "本回合結果" })).toBeVisible();
  await expect(page.getByText("這回合沒有錯字。")).toBeVisible();
  await expect(page.locator(".badge")).toHaveText("短文");
  await expect(page.getByTestId("result-cpm")).toBeVisible();
  await expect(page.locator(".statgrid em").nth(1)).toHaveText(`${chars.length}／${chars.length}`);
});
