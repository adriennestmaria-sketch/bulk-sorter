# Bulk Sorter (iPhone)

A web page that turns your iPhone's camera into a Pokémon bulk sorter. Point the phone at your cards and each one gets a box on screen:

- **Green** (with a chime): worth the cutoff or more (default $0.50, TCGplayer market price).
- **Red**: bulk.
- **Yellow**: check it yourself. Either reprints of this card have different prices, or no price was found.
- **Orange**: it couldn't recognise the card. Straighten it or cut the glare.

Every card you scan is also saved on the phone (Settings → Download log), and can later go to a Google Sheet (optional):
- an **All Scans** tab with every card
- a **Keepers** tab with only the cards worth selling

## Using it

1. Open the page in **Safari** on your iPhone and tap **Start camera**. Allow camera access.
2. Optional: tap **Share → Add to Home Screen** so it opens like an app.
3. **Handheld, any table:** hold the phone over one card so the card roughly fills the white corner guides. A big banner at the bottom says **KEEP $1.39** (green), **BULK $0.10** (red) or **CHECK** (yellow). Swap in the next card, and the banner updates within a second or two.
4. **With a stand and a dark mat (optional):** you can also lay out a 2 × 2 grid with a small gap between cards. Each card gets its own box.

Soft light helps; avoid glare on holos.

**Buttons**

| Button | What it does |
|---|---|
| Undo | Removes the last logged card (also from the sheet) |
| Keep | Keeps the identified cards on screen that aren't green yet, for example a reverse holo |
| Reverse holo | Uses reverse holo prices; turn it on while you sort a stack of reverse holos |
| − / + | Changes the price cutoff by $0.25 |
| ⚙︎ | Settings: cutoff, Google Sheet, sounds, download the log as CSV |

The first load downloads about 6 MB (the card library and scanner). After that it opens quickly.

## Connecting your Google Sheet

1. Create a new sheet at <https://sheets.new>.
2. Click **Extensions → Apps Script**, delete what's there, and paste in everything from `google_sheet_script.gs`.
3. On the line `const TOKEN = 'change-me';`, change `change-me` to any made-up password, then click Save.
4. Click **Deploy → New deployment**. For the type (gear icon), pick **Web app**. Set **Execute as: Me** and **Who has access: Anyone**, then click **Deploy**.
5. Authorise the script. Google may say the app is unverified, because it's your own script. Click **Advanced → Go to … (unsafe)** and then **Allow**.
6. Copy the **Web app URL**. On the phone, tap ⚙︎ and paste the URL and your password into the sheet fields, then tap Done.

The top bar shows "Sheet: connected" once the first card has been sent. If the phone is offline, cards wait on the phone and are sent when it's back online.

## Good to know

- Only English cards are recognised for now.
- Prices are TCGplayer US market prices from TCGdex. When TCGplayer has no price, the scanner uses Cardmarket's price instead, marked "(EU)".
- A reverse holo looks almost the same as a regular copy to the camera. When the reverse holo is worth keeping, the card's box says so, and you can tap Keep.
- Everything runs on the phone. Nothing is sent anywhere except price lookups (TCGdex) and your own Google Sheet.
