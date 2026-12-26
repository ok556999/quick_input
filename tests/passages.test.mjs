import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createEngine } from "../assets/engine.js";
import { PASSAGES } from "../assets/lessons.js";
import { tokenize } from "../assets/session.js";

const engine = createEngine(JSON.parse(readFileSync(new URL("../assets/data/table.json", import.meta.url), "utf8")));

const ORIGINAL_PASSAGES = [
  "今天天氣不錯，我們去海邊走走。帶一本小書，找個安靜的地方坐下。",
  "星期日早上，我搭地鐵去茶餐廳飲奶茶。八達通入閘，車廂很擠，要站一會兒。",
  "落雨的時候記得帶遮。街上的士不多，巴士又慢，不如走路去地鐵站。",
  "放工之後去街市買菜。今晚煮番茄炒蛋，再燙一碟菜心，小朋友說想飲湯。",
  "圖書館今天人不多。我借了兩本書，坐在窗邊慢慢看。外面的公園有人在散步。",
  "星期一早上，地鐵很擠。我抓住扶手，等了兩站才找到位子坐下。",
  "放工後去超市買菜。雞蛋、豆腐和青菜都在減價，我買了便當的材料。",
  "周末和小朋友去公園。他們跑步、踢球，我在長椅上看書，很寫意。",
  "落雨天不想出門。在家煲一鍋湯，聽音樂，等天氣好了再去行山。",
  "朋友約我看戲。散場已經九點，我們去茶餐廳吃宵夜，聊聊近況。",
  "屋苑會所有游泳池。下午人不多，我游了幾圈，再坐在池邊吹風。",
  "尋日打風，學校停了課。小朋友在家做功課，我在廚房準備晚餐。",
  "八達通餘額不夠。我去便利店增值，順便買了一瓶水和一份報紙。",
  "街市魚檔今天很新鮮。我買了一條魚和一把菜心，打算晚上蒸魚。",
  "公共圖書館很安靜。我借了兩本小說，坐在窗邊慢慢看，直到關門。",
  "早晨去茶餐廳。多士、火腿蛋和熱奶茶，是我最平常的早餐。",
  "診所外面排了長隊。我拿了籌，坐在椅上等，差不多半個小時才見醫生。",
  "假期想去離島。先坐渡輪，再沿海邊走，吃一杯雪糕，吹吹海風。",
  "新學年開始了。我買了筆、簿和書包，老師提醒我們要準時交功課。",
  "晚上和鄰居下棋。他說近日工作很忙，周末想約人去打羽毛球。",
];

const NEW_PASSAGES = [
  "放工後搭小巴回家。司機喊有落，我按鐘，在屋苑門口落車。",
  "周末坐叮叮。我坐上層靠窗，電車沿路慢慢行，風從窗口吹入來。",
  "星期天和家人去茶樓飲茶。點了蝦餃、燒賣和一壺普洱，慢慢傾偈。",
  "晚上行廟街。檔口賣衫和零食，好熱鬧，我買了一串魚蛋。",
  "星期六早上去行山。山路有點斜，走到山頂望見海，大家坐下飲水休息。",
  "喉嚨痛，我去藥房買藥。藥劑師叮囑我飯後服用，多飲暖水。",
  "我到郵政局寄信。填好地址，買了郵票，把信封交給櫃位職員。",
  "早晨去餅店買菠蘿油。再要一杯熱檸茶，一邊行一邊食，趕住返工。",
  "頭髮長了，我去髮型屋剪短。師傅問我洗唔洗頭，我說順便吹乾。",
  "返工趕時間，我在巴士站等車。車到了，我拍八達通，搵個位坐下。",
  "中秋晚上，我們在公園賞月。小朋友提著燈籠，桌上有月餅和柚子。",
  "晚飯後去海旁行。維港對岸燈火通明，風有點涼，我們慢慢行回家。",
  "加班到好夜，我去便利店買關東煮。熱湯配飯糰，食完再搭夜班車回家。",
  "周末約朋友打羽毛球。場館燈光很亮，打完一身汗，大家去飲凍檸茶。",
  "星期日去探婆婆。她煮了湯和白飯，叮囑我多吃菜，早點回家。",
  "放學經過小食店。老闆整緊雞蛋仔，熱辣辣，我買一份同同學分開食。",
  "年近歲晚，我和媽媽去花市。檔口擺滿桃花和水仙，我們揀了一盆回家。",
  "年初一去黃大仙上香。廟裡人好多，我們排隊，求個平安，再在附近食碗麵。",
  "朝早在屋苑樓下跑步。空氣清涼，跑完兩圈，返屋企沖涼再食早餐。",
  "返工等升降機。樓層顯示燈一直跳，終於到了，我讓長者先進去。",
];

test("short-passage practice keeps the original twenty and adds twenty more", () => {
  assert.equal(ORIGINAL_PASSAGES.length, 20);
  assert.equal(NEW_PASSAGES.length, 20);
  assert.equal(PASSAGES.length, 40);
  assert.deepEqual(PASSAGES.slice(0, 20), ORIGINAL_PASSAGES);
  assert.deepEqual(PASSAGES.slice(20), NEW_PASSAGES);
  assert.equal(PASSAGES[0], "今天天氣不錯，我們去海邊走走。帶一本小書，找個安靜的地方坐下。");
  assert.equal(new Set(PASSAGES).size, PASSAGES.length);
  assert.ok(PASSAGES.some((text) => text.startsWith("早晨去茶餐廳")));
  assert.ok(PASSAGES.some((text) => text.includes("八達通餘額不夠")));
  assert.ok(PASSAGES.some((text) => text.includes("假期想去離島")));
  assert.ok(PASSAGES.some((text) => text.startsWith("放工後搭小巴回家")));
  assert.ok(PASSAGES.some((text) => text.includes("慢慢傾偈")));
  assert.ok(PASSAGES.some((text) => text.includes("返工等升降機")));
});

test("every passage is typeable, and punctuation is skipped by default", () => {
  for (const text of PASSAGES) {
    const prepared = tokenize(text, engine, { typePunct: false });
    const han = [...text].filter((ch) => /\p{Script=Han}/u.test(ch));
    assert.ok(han.length >= 20, text);
    assert.deepEqual(prepared.items.map((item) => item.ch), han);
    assert.equal(prepared.missing.length, 0, text);
    assert.ok([...text].some((ch) => "，。、".includes(ch)), text);
    for (const ch of han) assert.equal(engine.has(ch), true, ch);
  }
});

test("new passages use only characters in the built-in Sucheng table", () => {
  for (const text of NEW_PASSAGES) {
    const han = [...text].filter((ch) => /\p{Script=Han}/u.test(ch));
    const missing = han.filter((ch) => !engine.has(ch));
    assert.deepEqual(missing, [], text);
    assert.equal(tokenize(text, engine, { typePunct: false }).missing.length, 0, text);
  }
});
