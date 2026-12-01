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

1. runs `node scripts/build-data.mjs`, which pulls the league from the Sleeper API (rosters, records, matchups, transactions, drafts, traded picks, injuries) and superflex values from KeepTradeCut;
2. commits the new files in `data/`;
3. redeploys the site to GitHub Pages.

To update right away, open **Actions → Nightly data pull → Run workflow**.

If KeepTradeCut can't be reached, the script keeps the last good values (`data/ktc.json`) and the site says which date they're from. Each night's values are kept in `data/history.json` (about 400 days), and the Value movers tab compares any two days.

When Sleeper rolls the league over to a new season, the script finds the new league ID and saves it to `config.json`.

## What isn't automatic

- **Rookie prospect board** (`data/prospects.json`): the rankings, notes and injury flags are researched by hand, so the nightly job doesn't change them. Edit the file, or regenerate it, to refresh it. Once the 2027 rookie draft is done, add a 2028 board.
- **Hall of Fame across seasons**: the pages show the current season. When the league moves to 2027, past seasons' games will need to be carried over (the script follows the new league ID, but it doesn't yet merge the old seasons).

## One-time setup

1. **Settings → General → Danger zone → Change visibility → Public.** Free GitHub Pages needs a public repository (private works on GitHub Pro).
2. **Settings → Pages → Build and deployment → Source: GitHub Actions.**
3. **Actions → Nightly data pull → Run workflow** once to publish the site. The address will be `https://jbeezy-1.github.io/suuupa/`.

## Running it locally

```sh
node scripts/build-data.mjs        # needs Node 20+, no packages
python3 -m http.server 8000        # then open http://localhost:8000
```
