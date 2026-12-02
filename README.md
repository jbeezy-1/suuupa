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
- **Research, weekly and free:** a scheduled Claude task runs every Tuesday at 10:31 PM CT on the repo owner's Claude plan, not the paid API. It searches for injuries, early-entry and return-to-school news, risers and fallers, and newer versions of the seven ranking boards. It updates flags, adds a dated sentence to each affected player's note, updates source ranks, adds missing prospects and removes players who go back to school. It then commits `data/prospects.json` to `main`, or to the `rookie-research` branch if it can't push to `main`. The nightly job picks it up at 11:59 PM either way. The Rookie tab shows the summary, who came off the board and the sources used.
- **When the rookie draft happens**, the board moves on to the next class by itself, and the weekly research rebuilds it.

The nightly script can also do the research itself through the paid Claude API: set `research.enabled` to `true` in `config.json` and add an `ANTHROPIC_API_KEY` repository secret. It's off. Its other settings (`everyNDays`, `model`, `effort`, `maxSearches`, `maxFetches`) are in the same block, and each run costs roughly $0.40–$1.00 (unmeasured).

## Win-now ↔ future slider

The slider at the top of the tracker blends two values for every player, both in KTC's scale:

- **Future** is the player's KTC dynasty value.
- **Win now** ranks each position by points per game this season (players with 3+ games first), then gives each rank the KTC value of the player who holds that rank by dynasty value. Picks are worth nothing toward win-now.

All the way left is plain KTC. The setting is remembered on each device and can be shared in a link (`&blend=60`). Value movers always uses plain KTC values.

## Hall of Fame across seasons

The pages show the current season. When the league moves to 2027, the script follows the new league ID, but past seasons' games aren't merged into the Hall of Fame yet. That needs to be added before next season.

## Setup checklist

1. **Make the repo public:** Settings → General → Danger zone → Change visibility → Public. Free GitHub Pages needs a public repo (private works on GitHub Pro).
2. **Turn on Pages:** Settings → Pages → Build and deployment → Source: **GitHub Actions**.
3. **Run it once:** Actions → Nightly data pull → Run workflow. When it finishes (about 2–5 minutes), the site is at `https://jbeezy-1.github.io/suuupa/`.
4. **Check the first run:** open the run and confirm the "Pull Sleeper and KeepTradeCut data" log says `KTC updated`, and the "Update the rookie board" log says `KTC devy: … players`.
5. **Share links:** send each manager `https://jbeezy-1.github.io/suuupa/?team=N` using the table above.
6. **Get failure emails:** GitHub emails the repo owner when a scheduled run fails. Make sure Actions notifications are on (github.com/settings/notifications → Actions).

## Running it locally

```sh
node scripts/build-data.mjs        # needs Node 20+, no packages
npm install && node scripts/update-prospects.mjs   # research runs only if ANTHROPIC_API_KEY is set
python3 -m http.server 8000        # then open http://localhost:8000
```
