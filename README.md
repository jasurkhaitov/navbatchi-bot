# 🛡️ Navbatchi Bot

A Telegram bot that reminds a group who is on duty every day.

- **19:00**: tomorrow's duty officers
- **08:00**: today's duty officers

```
🔔 Ertangi navbatchilar
📅 13-dekabr, Yakshanba

1. Pardayev Abdumannon
2. Aliboyev Murod
```

The bot posts to one group only and doesn't reply to anyone's messages.

---

## How it works

```
cron-job.org  ──(19:00 / 08:00)──▶  GitHub Actions  ──▶  node bot.js  ──▶  Telegram group
```

1. **cron-job.org** starts the workflow through the GitHub API at the scheduled time.
2. **GitHub Actions** runs `bot.js`.
3. The bot reads `schedule.json`, works out who is on duty for the day, and posts the message to the group.

Your computer doesn't need to stay on, because everything runs on servers on the internet.

---

## Files

| File | Purpose |
|---|---|
| `bot.js` | The bot's code (Node.js 18+, no dependencies) |
| `schedule.json` | Duty pairs and one-off swaps |
| `.github/workflows/navbatchi.yml` | GitHub Actions workflow |

---

## Duty schedule

`schedule.json`:

```json
{
  "cycleStart": "2026-07-28",
  "pairs": [
    ["Qurbonov Otabek", "Qurbonov G'ayrat"],
    ["Qarshiyev Shohrux", "O'rinov Ulug'bek"],
    ...
  ],
  "overrides": {}
}
```

- **`cycleStart`**: the date when the first pair in `pairs` was on duty.
- **`pairs`**: the duty pairs. Each day the next pair is on duty. After the last pair, the list starts again from the top, so 9 pairs make a 9-day cycle.
- **`overrides`**: swaps. If people trade a day, add only that date:

```json
"overrides": {
  "2026-12-31": ["Kenjayev Abbos", "Omonov Nurbek"]
}
```

All other days follow the normal rotation.

**When a new roster comes out:** write the new order in `pairs`, and set `cycleStart` to the date of the first pair's duty.

---

## Setup

### 1. Create the bot

1. In @BotFather, send `/newbot` and copy the token it gives you.
2. Add the bot to the group, and send `/start@bot_username` in the group.
3. In @BotFather, send `/setjoingroups`, choose your bot, then choose **Disable**. This stops other people from adding the bot to their groups.

### 2. GitHub secrets

Go to **Settings → Secrets and variables → Actions → New repository secret** and add:

| Name | Value |
|---|---|
| `BOT_TOKEN` | The token from @BotFather |
| `GROUP_ID` | The group ID, including the minus sign (e.g. `-5586543701`) |

**Getting the group ID:** before you add `GROUP_ID`, click **Actions → Navbatchilik xabari → Run workflow**. The bot won't send a message. Instead, the log lists the groups it can see:

```
Bot ko'rgan guruhlar (ID — nomi):
  -5586543701 — Test Notifier Group
```

Or open this in a browser: `https://api.telegram.org/bot<TOKEN>/getUpdates`

### 3. GitHub token (for cron-job.org)

Go to **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token** and set:

- Repository access: this repository only
- Permissions → **Actions: Read and write**
- Expiration: 1 year or *No expiration*

### 4. cron-job.org

Create two jobs. Both use these settings:

- **URL:** `https://api.github.com/repos/<user>/<repo>/actions/workflows/navbatchi.yml/dispatches`
- **Time zone:** `Asia/Tashkent`
- **Request method:** `POST`
- **Headers:**

| Key | Value |
|---|---|
| `Accept` | `application/vnd.github+json` |
| `Authorization` | `Bearer <GITHUB_TOKEN>` |
| `X-GitHub-Api-Version` | `2022-11-28` |
| `Content-Type` | `application/json` |

| Job | Schedule | Request body |
|---|---|---|
| Duty roster: evening | every day at 19:00 | `{"ref":"main","inputs":{"mode":"evening"}}` |
| Duty roster: morning | every day at 08:00 | `{"ref":"main","inputs":{"mode":"morning"}}` |

If **TEST RUN** returns **204 No Content**, the job is set up correctly. ⚠️ A test run posts a real message to the group.

> **Note:** a cloned job starts out disabled, so remember to turn on **Enable job**.

---

## Modes

| `mode` | Message | Date shown |
|---|---|---|
| `evening` | 🔔 Ertangi navbatchilar | tomorrow |
| `morning` | ☀️ Bugungi navbatchilar | today |
| empty | Chosen by Tashkent time: `evening` from 12:00, `morning` before 12:00 | |

To run it by hand: **Actions → Navbatchilik xabari → Run workflow**, then type `evening` or `morning` in the `mode` field.

### Local test

```bash
DRY_RUN=1 MODE=evening node bot.js
```

Nothing is sent. The message is only printed to the console.

---

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Log says `GROUP_ID sozlanmagan` | The `GROUP_ID` secret is missing. |
| `Bot qo'shilgan guruh topilmadi` | Send `/start@bot_username` in the group and run the workflow again. Telegram keeps these updates for only 24 hours. |
| getMe shows `"can_join_groups": false` and the bot can't see the group | In @BotFather, set `/setjoingroups` to **Enable**, re-add the bot to the group, get the ID, then set it back to **Disable**. |
| `400 Bad Request: group chat was upgraded to a supergroup chat` | The group became a supergroup and its ID changed (`-100...`). Get the new ID via getUpdates and update `GROUP_ID`. |
| `401 Unauthorized` (Telegram) | `BOT_TOKEN` is wrong or was revoked. |
| `401` / `403` / `404` on cron-job.org | The GitHub token has expired or lacks permission, or the repo or workflow name in the URL is wrong. |
| `fetch failed` | A short network outage. The bot retries after 5, 10 and 15 seconds, and an occasional red run is normal. |
| The message arrived twice | Most likely both TEST RUN and Run workflow were triggered. Don't use cron-job.org and a GitHub `schedule:` trigger at the same time. |

---

## Moving the bot to another group

1. In @BotFather, set `/setjoingroups` to **Enable**.
2. Add the bot to the new group and send `/start@bot_username` there.
3. Get the new group ID and update the `GROUP_ID` secret.
4. In @BotFather, set `/setjoingroups` back to **Disable**.
5. Remove the bot from the old group.
