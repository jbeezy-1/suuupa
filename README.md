# SUUUPA league site

A shared site for the SUUUPA 12-team superflex dynasty league (Sleeper), with two pages:

- **Team tracker** (`index.html`): your roster and lineup alerts, the scoreboard, standings, KTC value movers, league values, analytics, draft capital and the rookie draft board.
- **Hall of Fame** (`hall-of-fame.html`): trophy room, record book, head to head, managers, transactions, draft history and report cards.

## Seeing it as your team

The first time someone opens the site, it asks which team is theirs and remembers the answer on that device. They can switch teams from **Viewing as** at the top of either page. A link that ends in `?team=N` opens straight to that team, so each manager can get a personal link:

| N | Team |
|---|------|
| 1 | Los Pollos Hermanos |
| 2 | The Milford Men |
| 3 | Jaxson, Jaxoff |
| 4 | Stroud Boys |
| 5 | Waddle you doing stepbro? |
| 6 | Kohl's Cash Enthusiasts |
| 7 | Hammond Beer Techs |
| 8 | JAyDEN 4.99upremacy🥀🪦💔 |
| 9 | Wu-Tet Clan |
| 10 | Limerick Creamers |
| 11 | Poopknifer |
| 12 | Rebuilding Year 1 |

(The numbers are Sleeper roster IDs and stay the same if a team changes its name.)

## Nightly update

`.github/workflows/nightly.yml` runs every night at **11:59 PM Central** (it handles daylight saving time). It:

1. runs `scripts/build-data.mjs`: league data from the Sleeper API (rosters, records, matchups, transactions, drafts, traded picks, injuries) and superflex values from KeepTradeCut;
2. runs `scripts/update-prospects.mjs`: the rookie board (below);
3. commits the new files in `data/`;
4. redeploys the site to GitHub Pages.

To update right away, open **Actions → Nightly data pull → Run workflow**.

If KeepTradeCut can't be reached, the script keeps the last good values (`data/ktc.json`) and the site says which date they're from. Each night's values are kept in `data/history.json` (about 400 days), and the Value movers tab compares any two days. When Sleeper rolls the league over to a new season, the script finds the new league ID and saves it to `config.json`.

### Rookie board (`data/prospects.json`)

Every night:

- **KeepTradeCut devy values** are refreshed for every prospect and the watch list. This is free.
- **The board is re-ranked** from each source's ranks. Each player's spot is his average rank; a board deep enough to have ranked him that left him off counts against him; Mel Kiper's top 25 gets a one-spot bump.
- **Research (optional, needs an Anthropic API key):** Claude searches the web for injuries, early-entry and return-to-school news, risers and fallers, and newer versions of the seven ranking boards. It then updates flags, adds a dated sentence to each affected player's note, updates source ranks, adds missing prospects and removes players who return to school. The Rookie tab shows the night's summary, what came off the board and the sources it used.
- **When the rookie draft happens**, the board moves on to the next class by itself. The research step rebuilds it from the sources.

Without the API key, the research step is skipped and everything else still runs.

Settings in `config.json` → `research`:

| Setting | Default | What it does |
|---|---|---|
| `enabled` | `true` | Turn the research step off without removing the key |
| `everyNDays` | `7` | Research weekly (`7`), or every night (`1`) |
| `model` | `claude-opus-5-5` | Claude model used |
| `effort` | `medium` | How hard it thinks (`low`, `medium`, `high`) |
| `maxSearches` / `maxFetches` | `12` / `8` | Caps on web searches and page reads per night |

**Cost:** research is billed to your Anthropic API account. The rough, unmeasured estimate is $0.40–$1.00 a night, or about $10–30 a month. Check the real number in the Anthropic Console after the first few nights. With the current weekly setting (`everyNDays: 7`), expect a few dollars a month.

## Hall of Fame across seasons

The pages show the current season. When the league moves to 2027, the script follows the new league ID, but past seasons' games aren't merged into the Hall of Fame yet. That needs to be added before next season.

## Setup checklist

1. **Make the repo public:** Settings → General → Danger zone → Change visibility → Public. Free GitHub Pages needs a public repo (private works on GitHub Pro).
2. **Turn on Pages:** Settings → Pages → Build and deployment → Source: **GitHub Actions**.
3. **(Optional, for rookie research) Add your API key:** create a key at console.anthropic.com (Settings → API keys; the account needs billing set up), then in this repo go to Settings → Secrets and variables → Actions → New repository secret, name `ANTHROPIC_API_KEY`, and paste the key.
4. **Run it once:** Actions → Nightly data pull → Run workflow. When it finishes (about 2–5 minutes), the site is at `https://jbeezy-1.github.io/suuupa/`.
5. **Check the first run:** open the run and confirm the "Pull Sleeper and KeepTradeCut data" log says `KTC updated`, and the "Update the rookie board" log says `KTC devy: … players` (and `Research: …` if you added the key).
6. **Share links:** send each manager `https://jbeezy-1.github.io/suuupa/?team=N` using the table above.
7. **Get failure emails:** GitHub emails the repo owner when a scheduled run fails. Make sure Actions notifications are on (github.com/settings/notifications → Actions).

## Running it locally

```sh
node scripts/build-data.mjs        # needs Node 20+, no packages
npm install && node scripts/update-prospects.mjs   # research runs only if ANTHROPIC_API_KEY is set
python3 -m http.server 8000        # then open http://localhost:8000
```
