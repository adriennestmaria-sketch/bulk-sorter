# Bulk Sorter (iPhone)

A web page that turns your iPhone's camera into a Pokémon bulk sorter. Point the phone at your cards and each one gets a box on screen:

- **Green** (with a chime): worth the cutoff or more (default $0.50, TCGplayer market price).
- **Red**: bulk.
- **Yellow**: check it yourself. Either reprints of this card have different prices, or no price was found.
- **Orange**: it couldn't recognise the card. Straighten it or cut the glare.

Every card you scan is saved on the phone and, once connected, to your Google Sheet:
- an **All Scans** tab with every card
- a **Keepers** tab with only the cards worth selling

## Using it

1. Open the page in **Safari** on your iPhone and tap **Start camera**. Allow camera access.
2. Optional: tap **Share → Add to Home Screen** so it opens like an app.
3. Hold or mount the phone about 30 cm (a foot) above the cards, pointing straight down. Use a plain, dark-coloured mat that isn't pure black, and soft light so holos don't glare.
4. Slide cards in one at a time, or lay out a 2 × 2 grid with a small gap between cards.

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
