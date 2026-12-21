# Bulk Sorter (iPhone)

A web page that turns your iPhone's camera into a Pokémon bulk sorter. Hold a card under the phone and a big banner tells you which pile it goes in:

| Banner | Colour | Rule (editable in ⚙︎ Settings) | What to do with it |
|---|---|---|---|
| **SINGLE** | green | $1.00 or more | List it on its own (TCGplayer or eBay) |
| **INVENTORY** | blue | $0.10 to $1.00 | Cheap TCGplayer inventory |
| **SET BUNDLE** | purple | Under $0.10, from a set you own at least 30% of | Keep together to sell as a set bundle |
| **BULK LOT** | red | Everything else | Sell by the lot |
| **CHECK** / **NO PRICE** | yellow | Reprints have different prices, or no price found | Look it up yourself |

Prices are TCGplayer US market prices. If a reverse holo copy would land in a better pile, the banner says so ("if reverse holo: Single"). Tap **Single** to move the card(s) on screen to Singles.

## Grid mode: 25 cards at a time

Tap **Grid** to switch modes, and tap **One card** to switch back.

1. Lay out up to 25 cards in rows (5 × 5) on a plain, darker surface. Leave a small gap between cards.
2. Hold or mount the phone overhead, so all the cards fill the screen.
3. Within a second or two:
   - Cards worth setting aside (Singles, $1+) light up **green** with their price.
   - **Pink** with **♥ CUTE** means a cute card (baby Pokémon and kawaii favourites) for your cute packs.
   - Every other card gets a faint white outline, meaning it was read and logged.
   - Every read card shows its set and number underneath, so you can sort into set piles as you go.
   - **Yellow** means check it yourself. **Dashed orange** means it couldn't be read: nudge it straight or cut the glare.
4. Pull out the green cards, clear the table, and lay out the next 25.

Every card that's read is logged with its set, number, name, rarity, price and group. A card that's briefly covered by your hand isn't logged twice. The top bar shows how many cards on screen have been read.

Tap **Excel** to download the log as an Excel file, sorted by set and number. It has five tabs:
- **Inventory**: one row per card, with how many copies you have. This answers "how many of each card do we have in each set?"
- **All cards**: every card you've logged.
- **Set aside**: just the Singles.
- **Cute**: every card flagged cute.
- **Sets**: for each set, how many different cards and total copies you have, which numbers are missing, and the combined value.

The same data also goes to your Google Sheet if you've connected one (below).

Change what counts as "set aside" with the Singles price in ⚙︎ Settings. Also in Settings: turn the set labels on or off, and edit the list of cute Pokémon (one name per line or comma-separated).

If you already connected a Google Sheet before the cute flag was added, paste the new `google_sheet_script.gs` into Apps Script and choose **Deploy → Manage deployments → Edit → New version** so the sheet gets the Cute column and tab.

## Using it (one card at a time)

1. Open the page in **Safari** on your iPhone and tap **Start camera**. Allow camera access.
2. Optional: tap **Share → Add to Home Screen** so it opens like an app.
3. **Handheld, any table:** hold the phone over one card so the card roughly fills the white corner guides. The banner at the bottom shows the pile and price, for example **SINGLE $1.39**. Swap in the next card, and the banner updates within a second or two.
4. **With a stand and a dark mat (optional):** you can also lay out a 2 × 2 grid with a small gap between cards. Each card gets its own box.

Soft light helps; avoid glare on holos.

**Buttons**

| Button | What it does |
|---|---|
| Undo | Removes the last logged card (also from the sheet) |
| Single | Moves the identified cards on screen to Singles, for example a reverse holo that's worth more |
| Reverse holo | Uses reverse holo prices; turn it on while you sort a stack of reverse holos |
| ⚙︎ | Settings: group cutoffs, Google Sheet, sounds, download the log as CSV |

The first load downloads about 6 MB (the card library and scanner). After that it opens quickly.

## Connecting your Google Sheet (optional, about 5 minutes)

Do this once, on a computer.

1. Go to <https://sheets.new> to create a new Google Sheet. Give it a name, such as "Pokémon bulk".
2. In the sheet's menu, click **Extensions → Apps Script**. A code editor opens in a new tab.
3. Delete everything in the editor. Then open [google_sheet_script.gs](google_sheet_script.gs), copy all of it, and paste it in.
4. On the third line, `const TOKEN = 'change-me';`, replace `change-me` with a made-up password, for example `pikachu-4821`. Keep the quote marks. Click the **Save** icon (💾).
5. Click the blue **Deploy** button (top right) → **New deployment**.
6. Next to "Select type", click the gear icon ⚙ and choose **Web app**. Then set:
   - **Execute as:** Me
   - **Who has access:** Anyone

   Click **Deploy**.
7. Google asks you to authorise the script. Click **Authorize access** and pick your Google account. If you see "Google hasn't verified this app", that's expected, because it's your own script: click **Advanced**, then **Go to … (unsafe)**, then **Allow**.
8. Copy the **Web app URL**. It ends in `/exec`.
9. On your iPhone, open Bulk Sorter, tap **⚙︎**, paste the URL into **Google Sheet web app URL**, type your password into **Sheet password**, and tap **Done**.
10. Scan a card. The top bar should say **Sheet: connected**, and the sheet fills in by itself.

Your sheet gets these tabs:
- **All Scans**: every card you scan, with its group, price, reverse holo price, and links to TCGplayer and eBay sold listings.
- **Singles** and **Inventory**: just those groups, ready for listing.
- **Sets**: for each set you have cards from, how many you own out of the set, which numbers are missing, the combined value, and whether it's a bundle candidate (highlighted purple).

Cards scanned before you connected the sheet stay on the phone. You can download them from ⚙︎ → **Download log (CSV)**.

If you ever change the script, deploy it again with **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**. The URL stays the same.

## Good to know

- Only English cards are recognised for now. Digital-only Pokémon TCG Pocket cards are left out of the library.
- Prices are TCGplayer US market prices from TCGdex. When TCGplayer has no price, the scanner uses Cardmarket's price instead, marked "(EU)".
- A reverse holo looks almost the same as a regular copy to the camera. When the reverse holo is worth keeping, the card's box says so, and you can tap Keep.
- Everything runs on the phone. Nothing is sent anywhere except price lookups (TCGdex) and your own Google Sheet.
- **Set bundles build up as you scan.** Early in a session, few sets have reached 30%, so cheap cards go to Bulk lot. Later, the Sets tab shows which sets have become bundle candidates, and you can pull those cards back out of the bulk pile. To get bundles flagged sooner, lower the percentage in Settings.
