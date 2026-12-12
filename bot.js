// Navbatchilik boti: guruhga ertangi va bugungi navbatchilarni yuboradi.
// Ishga tushirish: node bot.js   (Node 18+; tashqi kutubxona kerak emas)
//
// Muhit o'zgaruvchilari:
//   BOT_TOKEN  — @BotFather bergan token (majburiy)
//   GROUP_ID   — xabar yuboriladigan guruh ID'si (masalan -1001234567890)
//   MODE       — "evening" (ertangi navbatchilar) yoki "morning" (bugungi).
//                Bo'sh bo'lsa, Toshkent vaqti bo'yicha aniqlanadi: 12:00 dan keyin — evening.
//   DRY_RUN    — "1" bo'lsa, xabar yuborilmaydi, faqat log'ga chiqadi.

const fs = require('fs');
const path = require('path');

const TZ = 'Asia/Tashkent';
const TOKEN = (process.env.BOT_TOKEN || '').trim();
const GROUP_ID = (process.env.GROUP_ID || '').trim();
const DRY_RUN = process.env.DRY_RUN === '1';

const schedule = JSON.parse(fs.readFileSync(path.join(__dirname, 'schedule.json'), 'utf8'));

const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul',
  'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const WEEKDAYS = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];

// Toshkentdagi joriy sana va soat
function tashkentNow(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
    }).formatToParts(date).map(p => [p.type, p.value])
  );
  return { ymd: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

// "YYYY-MM-DD" ustida kun qo'shish (UTC'da hisoblanadi, vaqt zonasi ta'sir qilmaydi)
function addDays(ymd, n) {
  const d = new Date(ymd + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function daysBetween(a, b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}

function dutyFor(ymd) {
  if (schedule.overrides && schedule.overrides[ymd]) return schedule.overrides[ymd];
  const n = schedule.pairs.length;
  const idx = ((daysBetween(schedule.cycleStart, ymd) % n) + n) % n;
  return schedule.pairs[idx];
}

function humanDate(ymd) {
  const d = new Date(ymd + 'T00:00:00Z');
  return `${d.getUTCDate()}-${MONTHS[d.getUTCMonth()]}, ${WEEKDAYS[d.getUTCDay()]}`;
}

function buildMessage(mode, ymd) {
  const names = dutyFor(ymd);
  const title = mode === 'evening' ? '🔔 Ertangi navbatchilar' : '☀️ Bugungi navbatchilar';
  const list = names.map((name, i) => `${i + 1}. ${name}`).join('\n');
  return `${title}\n📅 ${humanDate(ymd)}\n\n${list}`;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Telegram API so'rovi; tarmoq uzilsa 5, 10, 15 soniyadan keyin qayta urinadi
async function tg(method, body) {
  const delays = [5000, 10000, 15000];
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {}),
      });
      const data = await res.json();
      if (!data.ok) {
        // 429 — juda ko'p so'rov: aytilgan vaqt kutib, qayta urinamiz
        if (data.error_code === 429 && attempt < delays.length) {
          await sleep(((data.parameters && data.parameters.retry_after) || 5) * 1000);
          continue;
        }
        throw new Error(`Telegram ${method}: ${data.error_code} ${data.description}`);
      }
      return data.result;
    } catch (err) {
      const network = err.name === 'TypeError' || /fetch failed|ECONN|ETIMEDOUT|ENOTFOUND/i.test(String(err));
      if (!network || attempt >= delays.length) throw err;
      console.log(`Tarmoq xatosi (${err.message}), ${delays[attempt] / 1000} soniyadan keyin qayta urinaman...`);
      await sleep(delays[attempt]);
    }
  }
}

// GROUP_ID hali sozlanmagan bo'lsa: bot qo'shilgan guruhlarni log'ga chiqaradi
async function printGroups() {
  const updates = await tg('getUpdates', { allowed_updates: ['message', 'my_chat_member'] });
  const groups = new Map();
  for (const u of updates) {
    const chat = (u.message && u.message.chat) || (u.my_chat_member && u.my_chat_member.chat);
    if (chat && (chat.type === 'group' || chat.type === 'supergroup')) groups.set(chat.id, chat.title);
  }
  console.log('GROUP_ID sozlanmagan.');
  if (groups.size === 0) {
    console.log('Bot qo\'shilgan guruh topilmadi. Botni guruhga qo\'shing, guruhga istalgan xabar yozing va qayta ishga tushiring.');
  } else {
    console.log('Bot ko\'rgan guruhlar (ID — nomi):');
    for (const [id, title] of groups) console.log(`  ${id} — ${title}`);
    console.log('Kerakli ID\'ni GitHub\'da GROUP_ID secret sifatida saqlang.');
  }
}

async function main() {
  const now = tashkentNow();
  let mode = (process.env.MODE || '').trim().toLowerCase();
  if (mode !== 'evening' && mode !== 'morning') mode = now.hour >= 12 ? 'evening' : 'morning';

  const target = mode === 'evening' ? addDays(now.ymd, 1) : now.ymd;
  const text = buildMessage(mode, target);

  console.log(`Toshkent vaqti: ${now.ymd} ${now.hour}:xx, rejim: ${mode}, sana: ${target}`);
  console.log('---\n' + text + '\n---');

  if (DRY_RUN) { console.log('DRY_RUN: xabar yuborilmadi.'); return; }
  if (!TOKEN) throw new Error('BOT_TOKEN berilmagan');
  if (!GROUP_ID) { await printGroups(); return; }

  await tg('sendMessage', { chat_id: GROUP_ID, text });
  console.log(`Xabar guruhga yuborildi (${GROUP_ID}).`);
}

if (require.main === module) {
  main().catch(err => { console.error(err.message || err); process.exit(1); });
}

module.exports = { dutyFor, buildMessage, addDays, tashkentNow };
