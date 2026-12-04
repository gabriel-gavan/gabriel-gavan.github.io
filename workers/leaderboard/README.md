# Neon leaderboard (Cloudflare Worker + D1)

Leaderboards for the games that report a score (the list is `GAMES` in [`worker.js`](worker.js)), including
the two daily boards: the Daily Heist (fewest moves) and the Daily Drop in Fusion Drop. There are three
boards per game: today, this week and all time. Days and weeks use UTC, so everyone shares the same boards.

**Updating:** when `GAMES` changes, open the Worker in the Cloudflare dashboard, click **Edit code**, paste
the new `worker.js` and click **Deploy**. The database does not change. A game missing from the deployed
Worker shows "The leaderboard is not available right now" in its leaderboard window until then.

The website (`js/neon-progress.js`) calls this Worker at:

```
https://neon-leaderboard.gabi-gabz.workers.dev
```

Until it is deployed, the site works as before; the leaderboard parts stay hidden.

## Deploy from the Cloudflare dashboard (about 5 minutes, free plan)

1. **Create the database.** Go to **Storage & Databases → D1 SQL Database → Create**.
   Name it `neon-leaderboard`.
2. **Create the tables.** Open the database, go to the **Console** tab, paste all of
   [`schema.sql`](schema.sql) and click **Execute**.
3. **Create the Worker.** Go to **Compute (Workers) → Create → Start with Hello World**.
   Name it exactly `neon-leaderboard`, then click **Deploy**.
4. **Paste the code.** Click **Edit code**, replace everything with [`worker.js`](worker.js),
   then click **Deploy**.
5. **Connect the database.** On the Worker's page, go to **Settings → Bindings → Add → D1 database**.
   Set **Variable name** to `DB` and pick the `neon-leaderboard` database. Save, which redeploys
   the Worker.
6. **Check it.** Open https://neon-leaderboard.gabi-gabz.workers.dev/ in a browser. It should
   show `{"ok":true,"service":"neon-leaderboard"}`.

If the Worker ends up at a different address, put that address in `LB_URL` at the top of
`js/neon-progress.js`.

Command-line alternative: fill in the database id in [`wrangler.toml`](wrangler.toml), then run
`npx wrangler d1 execute neon-leaderboard --remote --file=schema.sql` and `npx wrangler deploy`.

## What it accepts

- **Allowed websites:** scores are only accepted from the sites in `ALLOWED_ORIGINS`
  (neonminigamehub.com and localhost:8000).
- **Score ranges:** a score outside the range a game can really produce is rejected. The ranges
  are in `GAMES`; Neon Putt, for example, allows 9–90 strokes.
- **Rate limit:** each IP address can send at most 30 scores or name changes per minute. IP
  addresses are stored only as a hash.
- **Names:** at most 16 letters, digits, spaces and `_ . -`. Names containing a word from
  `BANNED` become `Player-XXXX`.
- **Players:** each player is a random id made by their browser. There are no accounts and no
  personal data.
- **Cleanup:** day and week boards older than about 15 days are deleted automatically.

Like any browser-game leaderboard, it can still be cheated by someone who sends fake requests.
The checks above only make that harder. If you see a fake score, you can delete it in the D1
console:

```sql
DELETE FROM scores WHERE game = 'fusion-drop' AND name = 'Cheater';
```

## Free-plan limits

D1's free plan allows 5 million reads and 100,000 writes per day. Each saved score uses about
4 writes, so the free plan covers roughly 25,000 games per day.
