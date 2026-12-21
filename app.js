// Bulk Sorter: live Pokémon card sorter that runs in the phone's browser.
(function () {
  'use strict';

  // ---- tuning (same values as the Mac version) -----------------------------
  const MATCH_MAX = 175;       // worse than this = can't identify (bits out of 512)
  const REPRINT_MARGIN = 14;   // cards this close to the best are treated as possible reprints
  const VOTES_NEEDED = 3;      // same answer this many times of the last 6 looks
  const TRACK_TIMEOUT = 800;   // ms a card can vanish before it counts as removed
  const DETECT_MAX_SIDE = 960; // cards are found on a copy this size
  const PRICE_TTL = 24 * 3600 * 1000;
  const TCGDEX = 'https://api.tcgdex.net/v2/en/cards/';
  const REGULAR = ['normal', 'holofoil', 'unlimited-holofoil', 'unlimited', '1st-edition-holofoil', '1st-edition'];
  const COLUMNS = ['Scanned at', 'Group', 'Card', 'Set', 'Number', 'Rarity', 'Variant', 'Price (USD)',
    'Reverse holo price (USD)', 'TCGplayer', 'eBay sold listings', 'Card ID', 'Scan ID', 'Cute'];
  // The four sell groups, plus two "look at it yourself" states.
  const COLORS = { single: '#3cc83c', inventory: '#2f8cff', bundle: '#b04ee0', bulk: '#e63232',
    check: '#f0d200', noprice: '#f0d200', cute: '#ff4fa3',
    unknown: '#ff8c00', looking: '#aaaaaa', pricing: '#aaaaaa' };
  const STATUS = { single: 'Single', inventory: 'Inventory', bundle: 'Set bundle', bulk: 'Bulk lot',
    check: 'Check', noprice: 'No price' };
  const BANNER = { single: 'SINGLE', inventory: 'INVENTORY', bundle: 'SET BUNDLE', bulk: 'BULK LOT',
    check: 'CHECK', noprice: 'NO PRICE' };
  const FILED = ['single', 'inventory', 'bundle', 'bulk'];

  const $ = id => document.getElementById(id);
  const load = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast('Phone storage is full: download and clear the log'); } };

  const CUTE_DEFAULT = 'Pichu, Cleffa, Igglybuff, Togepi, Tyrogue, Smoochum, Elekid, Magby, Azurill, Wynaut, Budew, ' +
    'Chingling, Bonsly, Mime Jr., Happiny, Munchlax, Riolu, Mantyke, Toxel, Pikachu, Eevee, Vaporeon, Jolteon, Flareon, ' +
    'Espeon, Umbreon, Leafeon, Glaceon, Sylveon, Jigglypuff, Wigglytuff, Clefairy, Vulpix, Psyduck, Slowpoke, Snorlax, Mew, ' +
    'Bulbasaur, Charmander, Squirtle, Chikorita, Cyndaquil, Totodile, Marill, Azumarill, Hoppip, Wooper, Mareep, Teddiursa, ' +
    'Phanpy, Treecko, Torchic, Mudkip, Skitty, Plusle, Minun, Swablu, Spheal, Snorunt, Turtwig, Chimchar, Piplup, Pachirisu, ' +
    'Buneary, Shaymin, Snivy, Tepig, Oshawott, Minccino, Emolga, Joltik, Cottonee, Chespin, Fennekin, Froakie, Dedenne, ' +
    'Swirlix, Spritzee, Goomy, Rowlet, Litten, Popplio, Rockruff, Mimikyu, Comfey, Cutiefly, Bounsweet, Morelull, Togedemaru, ' +
    'Grookey, Scorbunny, Sobble, Yamper, Wooloo, Applin, Milcery, Alcremie, Snom, Hatenna, Sprigatito, Fuecoco, Quaxly, ' +
    'Pawmi, Fidough, Smoliv, Tandemaus, Maushold, Tinkatink, Cetoddle';
  const settings = Object.assign({ mode: 'grid', showSets: true, cuteList: CUTE_DEFAULT, singleMin: 1.0, inventoryMin: 0.10, bundlePct: 30,
    sheetUrl: '', sheetToken: '', sound: true, bulkSound: false }, load('bs.settings', {}));
  delete settings.threshold; // replaced by the group cutoffs
  let cuteRe = null;
  function buildCute() {
    const names = settings.cuteList.split(/[,\n]/).map(x => x.trim()).filter(Boolean)
      .map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    cuteRe = names.length ? new RegExp('(^|[^A-Za-z])(' + names.join('|') + ')($|[^A-Za-z])', 'i') : null;
  }
  buildCute();
  const isCute = idx => !!(cuteRe && cuteRe.test(data.cards[idx][1]));
  let cv = null, data = null, reverseMode = false;
  let tracks = [], nextTrackId = 1;
  let ghosts = []; // cards that just left view (a hand reaching in): don't log them twice
  const GHOST_MS = 30000, ID_BUDGET = 8; // identifications per frame, so 25 cards don't stall the camera
  const isGrid = () => settings.mode === 'grid';
  let log = load('bs.log', []);              // every logged card (rows as objects)
  let sessionRows = [];                       // this session's rows, newest last (for undo)
  let stats = { scanned: 0, single: 0, inventory: 0, bundle: 0, bulk: 0, value: 0 };

  // ---- feedback -------------------------------------------------------------
  let toastTimer = null;
  function toast(msg, ms = 2500) {
    const t = $('toast'); t.textContent = msg; t.style.display = 'block';
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.style.display = 'none'; }, ms);
  }
  let audio = null;
  function tone(freqs, dur, vol) {
    if (!audio) return;
    const now = audio.currentTime;
    freqs.forEach((f, i) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = 'sine'; o.frequency.value = f;
      const t0 = now + i * dur * 0.6;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g).connect(audio.destination); o.start(t0); o.stop(t0 + dur + 0.02);
    });
  }
  const chime = kind => {
    if (kind === 'single' && settings.sound) tone([880, 1320], 0.25, 0.35);
    else if (kind === 'inventory' && settings.sound) tone([660], 0.18, 0.25);
    else if (kind === 'bundle' && settings.sound) tone([520, 780], 0.16, 0.22);
    else if (kind === 'bulk' && settings.bulkSound) tone([220], 0.08, 0.15);
    else if (kind === 'undo') tone([660, 440], 0.15, 0.25);
  };

  // ---- prices ---------------------------------------------------------------
  const priceCache = load('bs.prices', {});
  const pricePending = new Set();
  let priceSaveTimer = null;
  function summarize(card) {
    const tcp = (card.pricing || {}).tcgplayer || {};
    const val = e => e ? (e.marketPrice ?? e.midPrice ?? e.lowPrice ?? null) : null;
    const out = { rarity: card.rarity || '', regular: null, reverse: null, variant: null, productId: null, source: null };
    for (const v of REGULAR) {
      const p = val(tcp[v]);
      if (p != null) { Object.assign(out, { regular: +p, variant: v, productId: tcp[v].productId, source: 'TCGplayer' }); break; }
    }
    const rp = val(tcp['reverse-holofoil']);
    if (rp != null) {
      out.reverse = +rp;
      out.productId = out.productId || tcp['reverse-holofoil'].productId;
      if (out.regular == null) Object.assign(out, { regular: +rp, variant: 'reverse-holofoil', source: 'TCGplayer' });
    }
    if (out.regular == null) {
      const cm = (card.pricing || {}).cardmarket || {};
      const p = cm.trend ?? cm.avg ?? cm['trend-holo'] ?? cm['avg-holo'];
      if (p != null) Object.assign(out, { regular: +p, variant: 'cardmarket', source: 'Cardmarket (EUR)',
        reverse: cm['trend-holo'] != null ? +cm['trend-holo'] : null });
    }
    return out;
  }
  function getPrice(cardId) {
    const hit = priceCache[cardId];
    if (hit && Date.now() - hit.fetched < PRICE_TTL) return hit;
    if (!pricePending.has(cardId)) {
      pricePending.add(cardId);
      (async () => {
        let info = null;
        for (let attempt = 0; attempt < 3 && !info; attempt++) {
          try {
            const r = await fetch(TCGDEX + encodeURIComponent(cardId));
            if (r.ok) info = summarize(await r.json());
          } catch (e) { /* retry */ }
          if (!info) await new Promise(res => setTimeout(res, 1000 * (attempt + 1)));
        }
        pricePending.delete(cardId);
        priceCache[cardId] = info ? Object.assign(info, { fetched: Date.now() })
          : { error: true, regular: null, reverse: null, fetched: Date.now() - PRICE_TTL + 60000 };
        clearTimeout(priceSaveTimer); priceSaveTimer = setTimeout(() => save('bs.prices', priceCache), 2000);
      })();
    }
    return hit || null;
  }
  function priceFor(idx) {
    const info = getPrice(data.cards[idx][0]);
    if (!info) return [null, null];
    if (reverseMode && info.reverse != null) return [info.reverse, info];
    return [info.regular, info];
  }

  // ---- sheet ----------------------------------------------------------------
  let sheetQueue = load('bs.sheetQueue', []);
  let sheetBusy = false;
  function setSheetStatus(s) { $('sheet-status').textContent = settings.sheetUrl ? s : ''; }
  function queueSheet(job) { if (!settings.sheetUrl) return; sheetQueue.push(job); save('bs.sheetQueue', sheetQueue); }
  async function postSheet(payload) {
    payload.token = settings.sheetToken;
    const body = JSON.stringify(payload);
    try {
      const r = await fetch(settings.sheetUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) return true;
      setSheetStatus('Sheet: ' + (j.error || ('HTTP ' + r.status)));
      return j.error === 'wrong token' ? 'fatal' : false;
    } catch (e) {
      // Some setups block reading the reply; fall back to a send we can't read.
      try {
        await fetch(settings.sheetUrl, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body });
        return true;
      } catch (e2) { setSheetStatus('Sheet: offline, will retry'); return false; }
    }
  }
  async function pumpSheet() {
    if (sheetBusy || !settings.sheetUrl) { if (!settings.sheetUrl) setSheetStatus('Sheet: not set up (saved on phone)'); return; }
    if (!sheetQueue.length) return;
    sheetBusy = true;
    // Send the waiting rows in one go; removals in order.
    const job = sheetQueue[0];
    let payload, take = 1;
    if (job.kind === 'append') {
      while (take < sheetQueue.length && take < 50 && sheetQueue[take].kind === 'append') take++;
      payload = { action: 'append', rows: sheetQueue.slice(0, take).map(j => j.row) };
    } else if (job.kind === 'sets') {
      payload = { action: 'sets', rows: job.rows };
    } else {
      payload = { action: 'remove', scanIds: [job.scanId] };
    }
    const ok = await postSheet(payload);
    if (ok === true) {
      sheetQueue.splice(0, take); save('bs.sheetQueue', sheetQueue);
      setSheetStatus(sheetQueue.length ? `Sheet: sending (${sheetQueue.length})` : 'Sheet: connected');
    } else if (ok === 'fatal') {
      setSheetStatus('Sheet: wrong password, check Settings');
    }
    sheetBusy = false;
  }
  setInterval(pumpSheet, 1500);

  // ---- log ------------------------------------------------------------------
  const ebayLink = (n, s, num) => 'https://www.ebay.com/sch/i.html?_nkw=' +
    encodeURIComponent(`${n} ${num} ${s} pokemon`).replace(/%20/g, '+') + '&LH_Sold=1&LH_Complete=1';
  const tcgLink = (pid, n) => pid ? `https://www.tcgplayer.com/product/${pid}`
    : `https://www.tcgplayer.com/search/pokemon/product?q=${encodeURIComponent(n)}`;
  const stamp = () => { const d = new Date(), p = x => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };

  const rowGroup = r => String(r.Group || r.Status || '');
  const groupKey = label => Object.keys(STATUS).find(k => label.startsWith(STATUS[k])) || '';

  // ---- sets: which cards of each set you have ---------------------------------
  let idToIdx = null, setCards = null, owned = new Map(); // set index -> Set of card indexes
  function buildSetIndex() {
    idToIdx = new Map(data.cards.map((c, i) => [c[0], i]));
    setCards = new Map();
    data.cards.forEach((c, i) => { if (!setCards.has(c[3])) setCards.set(c[3], []); setCards.get(c[3]).push(i); });
    owned = new Map();
    log.forEach(r => addOwned(r['Card ID']));
  }
  function addOwned(cardId) {
    const i = idToIdx.get(cardId); if (i == null) return;
    const si = data.cards[i][3];
    if (!owned.has(si)) owned.set(si, new Set());
    owned.get(si).add(i);
  }
  function rebuildOwned() { owned = new Map(); log.forEach(r => addOwned(r['Card ID'])); }
  function setTotal(si) { return data.sets[si][1] || setCards.get(si).length; }
  function setPct(si, extra) {
    const have = new Set(owned.get(si) || []); if (extra != null) have.add(extra);
    return 100 * have.size / setTotal(si);
  }
  function setsSnapshot() {
    const rows = [];
    for (const [si, have] of owned) {
      const all = setCards.get(si);
      const missing = all.filter(i => !have.has(i)).map(i => data.cards[i][2]);
      let value = 0;
      have.forEach(i => { const p = priceCache[data.cards[i][0]]; if (p && p.regular != null) value += p.regular; });
      const pct = 100 * have.size / setTotal(si);
      rows.push([data.sets[si][0], have.size, setTotal(si), Math.round(pct), missing.length,
        missing.join(', '), Math.round(value * 100) / 100, pct >= settings.bundlePct ? 'Yes' : 'No']);
    }
    rows.sort((a, b) => b[3] - a[3]);
    return rows;
  }
  let setsTimer = null;
  function queueSets() {
    if (setsTimer) return; // at most one update every few seconds
    setsTimer = setTimeout(() => {
      setsTimer = null;
      if (!settings.sheetUrl) return;
      sheetQueue = sheetQueue.filter(j => j.kind !== 'sets');
      queueSheet({ kind: 'sets', rows: setsSnapshot() });
    }, 4000);
  }

  function logCard(t) {
    const [id, name, number, si] = data.cards[t.card];
    const [setName, setTotal] = data.sets[si];
    const [price, info0] = priceFor(t.card);
    const info = info0 || {};
    const variant = reverseMode && info.reverse != null ? 'reverse-holofoil' : (info.variant || '');
    const status = STATUS[t.state] + (t.forcedKeep ? ' (manual)' : '');
    const row = {
      'Scanned at': stamp(), 'Group': status, 'Card': name, 'Set': setName,
      'Number': setTotal ? `${number}/${setTotal}` : number, 'Rarity': info.rarity || '', 'Variant': variant,
      'Price (USD)': price != null ? Math.round(price * 100) / 100 : '',
      'Reverse holo price (USD)': info.reverse != null ? Math.round(info.reverse * 100) / 100 : '',
      'TCGplayer': tcgLink(info.productId, name), 'eBay sold listings': ebayLink(name, setName, number),
      'Card ID': id, 'Scan ID': Math.random().toString(16).slice(2, 12), 'Cute': isCute(t.card) ? 'Yes' : '',
    };
    log.push(row); save('bs.log', log); sessionRows.push(row);
    queueSheet({ kind: 'append', row: COLUMNS.map(c => row[c]) });
    t.loggedRow = row;
    addOwned(id); queueSets();
    stats.scanned++;
    if (stats[t.state] != null) stats[t.state]++;
    if (t.state === 'single' || t.state === 'inventory') stats.value += price || 0;
    if (!isGrid() || t.state === 'single') chime(t.state);
  }
  function removeRow(row) {
    log = log.filter(r => r !== row && r['Scan ID'] !== row['Scan ID']); save('bs.log', log);
    sessionRows = sessionRows.filter(r => r !== row);
    queueSheet({ kind: 'remove', scanId: row['Scan ID'] });
    rebuildOwned(); queueSets();
    stats.scanned--;
    const g = groupKey(rowGroup(row));
    if (stats[g] != null) stats[g]--;
    if (g === 'single' || g === 'inventory') stats.value -= row['Price (USD)'] || 0;
  }
  function undo() {
    const row = sessionRows[sessionRows.length - 1];
    if (!row) return toast('Nothing to undo');
    removeRow(row);
    tracks.forEach(t => { if (t.loggedRow === row) { t.forcedKeep = false; t.state = 'undone'; } });
    chime('undo');
    toast(`Removed ${row.Card} (${rowGroup(row)})`);
  }
  function forceKeep() {
    let n = 0;
    tracks.forEach(t => { if (t.card != null && t.state !== 'single' && t.state !== 'undone') { t.forcedKeep = true; n++; } });
    toast(n ? `Moved ${n} card(s) to Singles` : 'No identified cards on screen');
  }

  // ---- recognition ------------------------------------------------------------
  // The guide box: a card-shaped target in the middle of the picture. A card held
  // roughly inside it is recognised even when its edges can't be found
  // (light table, no stand, busy background).
  function guideQuad(vw, vh, f = 1, dx = 0, dy = 0) {
    const ratio = 63 / 88;
    const h = Math.min(vh * 0.72, (vw * 0.80) / ratio) * f, w = h * ratio;
    const cx = vw / 2 + dx * w, cy = vh / 2 + dy * h;
    return [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]];
  }
  const GUIDE_TRIES = [[1, 0, 0], [0.9, 0, 0], [1.1, 0, 0], [0.82, 0, 0]];
  function identifyGuide(fullMat, vw, vh) {
    let best = { idx: null, cands: [], score: 1e9 };
    for (const [f, dx, dy] of GUIDE_TRIES) {
      const w = Vision.warpCard(cv, fullMat, guideQuad(vw, vh, f, dx, dy));
      const r = identify(w, true); w.delete();
      if (r.score < best.score) best = r;
      if (best.score < 110) break; // clearly matched, stop early
    }
    if (best.score > MATCH_MAX) return { idx: null, cands: [], score: best.score };
    return best;
  }

  function identify(warped, raw) {
    let best = null;
    for (const flip of [false, true]) {
      let img = warped;
      if (flip) { img = new cv.Mat(); cv.rotate(warped, img, cv.ROTATE_180); }
      const d = Vision.distances(Vision.fingerprint(cv, img), data.inner, data.art);
      if (flip) img.delete();
      let bi = 0; for (let i = 1; i < d.length; i++) if (d[i] < d[bi]) bi = i;
      if (!best || d[bi] < best.score) best = { idx: bi, score: d[bi], d };
    }
    if (best.score > MATCH_MAX && !raw) return { idx: null, cands: [], score: best.score };
    const cands = [];
    for (let i = 0; i < best.d.length; i++) if (best.d[i] <= best.score + REPRINT_MARGIN) cands.push(i);
    cands.sort((a, b) => best.d[a] - best.d[b]);
    return { idx: best.idx, cands: cands.slice(0, 6), score: best.score };
  }

  const priceTier = p => p >= settings.singleMin ? 'single' : p >= settings.inventoryMin ? 'inventory' : 'low';

  function decide(t) {
    const prices = t.cands.map(priceFor);
    if (prices.some(([, info]) => info == null)) return 'pricing';
    const known = prices.map(([p]) => p).filter(p => p != null);
    if (!known.length) return 'noprice';
    const tiers = new Set(known.map(priceTier));
    if (tiers.size > 1) return 'check';
    const tier = [...tiers][0];
    if (tier !== 'low') return tier;
    // Cheap card: a set bundle if you own enough of its set, otherwise a bulk lot.
    return setPct(data.cards[t.card][3], t.card) >= settings.bundlePct ? 'bundle' : 'bulk';
  }

  const center = q => [q.reduce((s, p) => s + p[0], 0) / 4, q.reduce((s, p) => s + p[1], 0) / 4];

  function look(t, getFull, w, h) {
    if (t.isGuide) return identifyGuide(getFull(), w, h);
    const warped = Vision.warpCard(cv, getFull(), t.quad);
    const r = identify(warped); warped.delete();
    return r;
  }

  function updateTracks(quads, getFull, w, h, now, guideOnly) {
    const diag = Math.hypot(w, h);
    let unmatched = quads.map((q, i) => i);
    for (const t of tracks) {
      if (!unmatched.length) break;
      const c = center(t.quad);
      let bk = -1, bd = Infinity;
      unmatched.forEach((qi, k) => { const qc = center(quads[qi]); const d = Math.hypot(qc[0] - c[0], qc[1] - c[1]); if (d < bd) { bd = d; bk = k; } });
      if (bd < 0.12 * diag) { t.quad = quads[unmatched[bk]]; unmatched.splice(bk, 1); t.lastSeen = now; t.seenNow = true; }
    }
    for (const qi of unmatched) {
      if (guideOnly === quads[qi] && tracks.some(t => t.isGuide)) continue;
      tracks.push({ id: nextTrackId++, quad: quads[qi], lastSeen: now, votes: [], card: null, cands: [],
        state: 'looking', loggedRow: null, forcedKeep: false, seenNow: true, sightings: 0, misses: 0 });
    }
    tracks = tracks.filter(t => {
      if (now - t.lastSeen < TRACK_TIMEOUT) return true;
      if (t.card != null && t.loggedRow) ghosts.push({ card: t.card, c: center(t.quad), row: t.loggedRow, time: now });
      return false;
    });
    ghosts = ghosts.filter(g => now - g.time < GHOST_MS);

    // Cards still waiting to be identified go first; each frame does only so much work.
    let budget = ID_BUDGET;
    const order = tracks.slice().sort((a, b) => (a.card == null ? 0 : 1) - (b.card == null ? 0 : 1));
    for (const t of order) {
      if (!t.seenNow) continue;
      t.seenNow = false;
      if (budget <= 0 && (t.card == null || t.sightings % 5 === 4)) continue;
      t.isGuide = t.quad === guideOnly;
      if (t.card != null && ++t.sightings % (t.isGuide ? 2 : 5) === 0 && t.state !== 'undone') {
        // Every few looks, make sure it's still the same card (a quick swap keeps the same spot).
        const r = look(t, getFull, w, h); budget--;
        if (r.idx != null && !t.cands.includes(r.idx) && !r.cands.includes(t.card)) t.misses++;
        else if (r.idx == null && t.isGuide) t.misses++; // card taken out of the guide
        else if (r.idx != null) t.misses = 0;
        if (t.misses >= 2) Object.assign(t, { votes: [], card: null, cands: [], state: 'looking', loggedRow: null,
          forcedKeep: false, misses: 0, id: nextTrackId++ });
      }
      if (t.card == null) {
        const r = look(t, getFull, w, h); budget--;
        t.votes.push(r.idx); if (t.votes.length > 6) t.votes.shift();
        if (r.idx != null) getPrice(data.cards[r.idx][0]);
        const counts = {};
        t.votes.forEach(v => { if (v != null) counts[v] = (counts[v] || 0) + 1; });
        const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
        if (top && top[1] >= VOTES_NEEDED) {
          t.card = +top[0];
          t.cands = r.cands.includes(t.card) ? r.cands : [t.card];
          // Same card back in the same spot after a hand passed over it: it's already logged.
          const c = center(t.quad), diag = Math.hypot(w, h);
          const gi = ghosts.findIndex(g => g.card === t.card && Math.hypot(g.c[0] - c[0], g.c[1] - c[1]) < 0.08 * diag);
          if (gi >= 0) { t.loggedRow = ghosts[gi].row; ghosts.splice(gi, 1); }
        }
        if (t.card == null) { t.state = (t.votes.length === 6 && !top) ? 'unknown' : 'looking'; continue; }
      }
      if (t.state === 'undone') continue;
      const prev = t.state;
      t.state = t.forcedKeep ? 'single' : decide(t);
      if (STATUS[t.state]) {
        if (!t.loggedRow) logCard(t);
        else if (t.forcedKeep && !rowGroup(t.loggedRow).startsWith('Single')) { removeRow(t.loggedRow); logCard(t); }
      }
      if (t.state === 'bulk' && prev !== 'bulk' && !isGrid()) chime('bulk');
    }
  }

  // ---- camera loop --------------------------------------------------------------
  const video = $('video'), view = $('view'), vctx = view.getContext('2d');
  const full = document.createElement('canvas'), fctx = full.getContext('2d', { willReadFrequently: true });
  const small = document.createElement('canvas'), sctx = small.getContext('2d', { willReadFrequently: true });
  let busy = false;

  function process() {
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh) return;
    if (full.width !== vw || full.height !== vh) { full.width = vw; full.height = vh; }
    fctx.drawImage(video, 0, 0, vw, vh);
    const scale = Math.min(1, DETECT_MAX_SIDE / Math.max(vw, vh));
    const sw = Math.round(vw * scale), sh = Math.round(vh * scale);
    if (small.width !== sw || small.height !== sh) { small.width = sw; small.height = sh; }
    sctx.drawImage(full, 0, 0, sw, sh);
    const smat = cv.matFromImageData(sctx.getImageData(0, 0, sw, sh));
    const quads = Vision.findCards(cv, smat).map(q => q.map(p => [p[0] / scale, p[1] / scale]));
    smat.delete();
    const g = guideQuad(vw, vh);
    const inGuide = q => { const c = center(q); return c[0] > g[0][0] && c[0] < g[1][0] && c[1] > g[0][1] && c[1] < g[2][1]; };
    let guideOnly = null;
    if (!isGrid() && !quads.some(inGuide)) { guideOnly = g; quads.push(g); }
    let fmat = null;
    const getFull = () => fmat || (fmat = cv.matFromImageData(fctx.getImageData(0, 0, vw, vh)));
    updateTracks(quads, getFull, vw, vh, performance.now(), guideOnly);
    if (fmat) fmat.delete();
  }

  function draw() {
    const dpr = window.devicePixelRatio || 1;
    const W = Math.round(view.clientWidth * dpr), H = Math.round(view.clientHeight * dpr);
    if (view.width !== W || view.height !== H) { view.width = W; view.height = H; }
    vctx.fillStyle = '#000'; vctx.fillRect(0, 0, W, H);
    const vw = full.width, vh = full.height;
    if (!vw) return;
    const s = Math.min(W / vw, H / vh), ox = (W - vw * s) / 2, oy = (H - vh * s) / 2;
    vctx.drawImage(full, ox, oy, vw * s, vh * s);
    const P = p => [ox + p[0] * s, oy + p[1] * s];
    const base = Math.max(13, Math.min(W, H) / 26);

    if (isGrid()) { drawGrid(P, W, H, base, dpr); return; }
    // Card guide: corner brackets in the middle of the picture.
    const gq = guideQuad(vw, vh).map(P);
    const arm = (gq[1][0] - gq[0][0]) * 0.18;
    vctx.strokeStyle = 'rgba(255,255,255,0.85)'; vctx.lineWidth = Math.max(3, base * 0.18); vctx.lineCap = 'round';
    [[0, 1, 3], [1, 0, 2], [2, 3, 1], [3, 2, 0]].forEach(([a, b, c]) => {
      const [x, y] = gq[a];
      const ux = Math.sign(gq[b][0] - x), vy = Math.sign(gq[c][1] - y);
      vctx.beginPath(); vctx.moveTo(x + ux * arm, y); vctx.lineTo(x, y); vctx.lineTo(x, y + vy * arm); vctx.stroke();
    });

    let main = null; // the card to show in the big banner
    for (const t of tracks) {
      if (t.state === 'undone') continue;
      if (t.isGuide && t.card == null) continue; // nothing recognised in the guide yet
      if (STATUS[t.state] && (!main || t.isGuide)) main = t;
      const color = COLORS[t.state] || '#aaa';
      const pts = t.quad.map(P);
      const strong = FILED.includes(t.state);
      vctx.beginPath(); pts.forEach((p, i) => i ? vctx.lineTo(p[0], p[1]) : vctx.moveTo(p[0], p[1])); vctx.closePath();
      if (strong) { vctx.globalAlpha = 0.2; vctx.fillStyle = color; vctx.fill(); vctx.globalAlpha = 1; }
      vctx.lineWidth = strong ? base * 0.45 : base * 0.2; vctx.strokeStyle = color; vctx.stroke();

      const lines = [];
      if (t.card != null) {
        const [, name, number, si] = data.cards[t.card];
        const [price, info] = priceFor(t.card);
        lines.push([name, 1.0, true]);
        lines.push([`${data.sets[si][0]} ${number}`, 0.75, false]);
        if (price != null) {
          let big = '$' + price.toFixed(2);
          if (info && String(info.source).startsWith('Cardmarket')) big += ' (EU)';
          lines.push([big, 1.6, true]);
          if (!reverseMode && info && info.reverse != null) lines.push([`reverse holo $${info.reverse.toFixed(2)}`, 0.7, false]);
        } else lines.push([t.state === 'pricing' ? 'getting price…' : 'no price found', 0.85, false]);
        if (t.state === 'check') lines.push(['CHECK: reprints differ', 0.8, true]);
        else if (!reverseMode && info && info.reverse != null && FILED.includes(t.state)) {
          const rt = priceTier(info.reverse);
          if (rt !== 'low' && FILED.indexOf(rt) < FILED.indexOf(t.state)) lines.push([`If reverse holo: ${STATUS[rt]}`, 0.8, true]);
        }
      } else if (t.state === 'unknown') {
        lines.push(["Can't identify", 1.0, true]); lines.push(['straighten / less glare', 0.8, false]);
      } else lines.push(['…', 1.0, true]);

      // Label sits on the card itself, sized to it, so neighbours never overlap.
      const cx = pts.reduce((a, p) => a + p[0], 0) / 4, cy = pts.reduce((a, p) => a + p[1], 0) / 4;
      const cardW = Math.min(Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]),
                             Math.hypot(pts[2][0] - pts[3][0], pts[2][1] - pts[3][1]));
      const maxW = Math.max(cardW * 1.05, base * 6);
      const unit = Math.max(base * 0.55, Math.min(base * 1.1, cardW / 8));
      const fit = (txt, px, bold) => {
        vctx.font = `${bold ? 700 : 400} ${px}px -apple-system, sans-serif`;
        if (vctx.measureText(txt).width <= maxW - unit * 0.6) return txt;
        let t2 = txt; while (t2.length > 1 && vctx.measureText(t2 + '…').width > maxW - unit * 0.6) t2 = t2.slice(0, -1);
        return t2 + '…';
      };
      // Price first and biggest.
      const order = lines.length >= 3 && t.card != null ? [lines[2], lines[0], lines[1], ...lines.slice(3)] : lines;
      const rows = order.map(([txt, sz, bold]) => { const px = unit * sz; return [fit(txt, px, bold), px, bold]; });
      const pad = unit * 0.35;
      let bw = 0, bh = pad;
      rows.forEach(([txt, px, bold]) => { vctx.font = `${bold ? 700 : 400} ${px}px -apple-system, sans-serif`;
        bw = Math.max(bw, vctx.measureText(txt).width); bh += px * 1.2; });
      bw += pad * 2; bh += pad * 0.5;
      const hudH = ($('hud').offsetHeight || 40) * dpr;
      const x = Math.max(2, Math.min(cx - bw / 2, W - bw - 2));
      const y = Math.max(hudH + 2, Math.min(cy - bh / 2, H - bh - 2));
      vctx.fillStyle = 'rgba(15,15,15,0.85)'; vctx.fillRect(x, y, bw, bh);
      vctx.lineWidth = Math.max(2, unit * 0.12); vctx.strokeStyle = color; vctx.strokeRect(x, y, bw, bh);
      let ty = y + pad;
      vctx.textBaseline = 'top'; vctx.textAlign = 'center';
      rows.forEach(([txt, px, bold], i) => {
        vctx.font = `${bold ? 700 : 400} ${px}px -apple-system, sans-serif`;
        vctx.fillStyle = i === 0 && strong ? color : '#fff';
        vctx.fillText(txt, x + bw / 2, ty); ty += px * 1.2;
      });
      vctx.textAlign = 'left';
    }
    drawBanner(main, W, H, base, dpr);
  }

  // Overhead grid: only the cards worth setting aside light up.
  function drawGrid(P, W, H, base, dpr) {
    let aside = 0, read = 0, cuteCount = 0;
    for (const t of tracks) {
      if (t.state === 'undone') continue;
      const pts = t.quad.map(P);
      const path = () => { vctx.beginPath(); pts.forEach((p, i) => i ? vctx.lineTo(p[0], p[1]) : vctx.moveTo(p[0], p[1])); vctx.closePath(); };
      const cardW = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
      if (t.card != null) read++;
      const cx = pts.reduce((a, p) => a + p[0], 0) / 4, cy = pts.reduce((a, p) => a + p[1], 0) / 4;
      const tag = (txt, px, bg, y, weight = 800) => {
        vctx.font = `${weight} ${px}px -apple-system, sans-serif`;
        let t2 = txt; const maxW = cardW * 1.02;
        while (t2.length > 2 && vctx.measureText(t2).width + px * 0.5 > maxW) t2 = t2.slice(0, -2) + '…';
        const tw = Math.min(maxW, vctx.measureText(t2).width + px * 0.5);
        vctx.fillStyle = bg; vctx.fillRect(cx - tw / 2, y - px * 0.7, tw, px * 1.4);
        vctx.fillStyle = '#fff'; vctx.textAlign = 'center'; vctx.textBaseline = 'middle';
        vctx.fillText(t2, cx, y); vctx.textAlign = 'left';
      };
      const cute = t.card != null && isCute(t.card);
      if (t.state === 'single') {
        aside++;
        path(); vctx.globalAlpha = 0.28; vctx.fillStyle = COLORS.single; vctx.fill(); vctx.globalAlpha = 1;
        vctx.lineWidth = Math.max(4, cardW * 0.07); vctx.strokeStyle = COLORS.single; vctx.stroke();
        const [price] = priceFor(t.card);
        tag(price != null ? '$' + price.toFixed(2) : '★', Math.max(12, cardW / 4.2), 'rgba(10,60,10,0.9)', cy);
      } else if (cute) {
        path(); vctx.globalAlpha = 0.22; vctx.fillStyle = COLORS.cute; vctx.fill(); vctx.globalAlpha = 1;
        vctx.lineWidth = Math.max(4, cardW * 0.06); vctx.strokeStyle = COLORS.cute; vctx.stroke();
      } else if (t.state === 'check') {
        path(); vctx.lineWidth = Math.max(3, cardW * 0.035); vctx.strokeStyle = COLORS.check; vctx.stroke();
      } else if (t.state === 'unknown') {
        path(); vctx.setLineDash([cardW * 0.08, cardW * 0.06]);
        vctx.lineWidth = Math.max(3, cardW * 0.035); vctx.strokeStyle = COLORS.unknown; vctx.stroke(); vctx.setLineDash([]);
      } else if (t.card != null) {
        // Read and logged, nothing to do: a faint outline.
        path(); vctx.lineWidth = Math.max(1.5, cardW * 0.012); vctx.strokeStyle = 'rgba(255,255,255,0.55)'; vctx.stroke();
      }
      if (cute) { cuteCount++; tag('♥ CUTE', Math.max(10, cardW / 7), 'rgba(200,40,120,0.92)', cy - cardW * 0.42); }
      if (t.card != null && settings.showSets) {
        const [, , number, si] = data.cards[t.card];
        const label = (t.state === 'check' ? 'set? ' : '') + `${data.sets[si][0]} ${number}`;
        tag(label, Math.max(9, cardW / 9.5), 'rgba(0,0,0,0.78)', cy + cardW * 0.55, 600);
      }
    }
    gridInfo = { aside, read, cute: cuteCount, onScreen: tracks.length };
  }
  let gridInfo = { aside: 0, read: 0, onScreen: 0 };

  // Big result strip above the buttons, readable at arm's length.
  function drawBanner(t, W, H, base, dpr) {
    const bar = $('controls').offsetHeight * dpr || 80;
    const bh = base * 3.4, y = H - bar - bh;
    if (!t) {
      vctx.fillStyle = 'rgba(0,0,0,0.55)'; vctx.fillRect(0, y, W, bh);
      vctx.fillStyle = '#ddd'; vctx.textAlign = 'center'; vctx.textBaseline = 'middle';
      vctx.font = `600 ${base * 1.0}px -apple-system, sans-serif`;
      vctx.fillText('Fit a card inside the corners', W / 2, y + bh / 2);
      vctx.textAlign = 'left';
      return;
    }
    const [price] = priceFor(t.card);
    const name = data.cards[t.card][1];
    const word = BANNER[t.state];
    vctx.fillStyle = COLORS[t.state]; vctx.fillRect(0, y, W, bh);
    vctx.fillStyle = t.state === 'check' || t.state === 'noprice' ? '#111' : '#fff';
    vctx.textBaseline = 'middle'; vctx.textAlign = 'left';
    vctx.font = `800 ${base * 1.9}px -apple-system, sans-serif`;
    const left = `${word}${price != null ? '  $' + price.toFixed(2) : ''}`;
    vctx.fillText(left, base * 0.7, y + bh * 0.38);
    vctx.font = `600 ${base * 0.9}px -apple-system, sans-serif`;
    const si = data.cards[t.card][3];
    let sub = name;
    if (isCute(t.card)) sub = '♥ CUTE · ' + sub;
    if (t.state === 'check') sub += ': reprints have different prices';
    else if (t.state === 'bundle' || t.state === 'bulk') {
      const have = (owned.get(si) || new Set()).size;
      sub += ` · ${data.sets[si][0]} ${have}/${setTotal(si)}`;
    }
    const [, info] = priceFor(t.card);
    if (!reverseMode && info && info.reverse != null && FILED.includes(t.state)) {
      const rt = priceTier(info.reverse);
      if (rt !== 'low' && FILED.indexOf(rt) < FILED.indexOf(t.state)) sub += ` · if reverse holo: ${STATUS[rt]}`;
    }
    vctx.fillText(sub, base * 0.75, y + bh * 0.78);
  }

  function updateHud() {
    $('stats').textContent = isGrid()
      ? `${reverseMode ? 'REVERSE HOLO · ' : ''}Read ${gridInfo.read} of ${gridInfo.onScreen} · Set aside ${gridInfo.aside} · Cute ${gridInfo.cute || 0} · Logged ${log.length}`
      : `${reverseMode ? 'REVERSE HOLO · ' : ''}Singles ${stats.single} · Inventory ${stats.inventory} · Bundles ${stats.bundle} · Bulk ${stats.bulk}`;
  }

  function loop() {
    if (cv && data && !busy && video.readyState >= 2) {
      busy = true;
      try { process(); } catch (e) { console.error(e); }
      busy = false;
    }
    draw(); updateHud();
    requestAnimationFrame(loop);
  }

  // ---- startup ------------------------------------------------------------------
  async function loadData() {
    const [meta, inner, art] = await Promise.all([
      fetch('data/meta.json').then(r => r.json()),
      fetch('data/inner.bin').then(r => r.arrayBuffer()),
      fetch('data/art.bin').then(r => r.arrayBuffer()),
    ]);
    data = { cards: meta.cards, sets: meta.sets, built: meta.built, inner: new Uint8Array(inner), art: new Uint8Array(art) };
    buildSetIndex();
    checkReady();
  }
  window.cvScriptLoaded = () => {
    const c = window.cv;
    const set = m => { cv = m; checkReady(); };
    if (c instanceof Promise) c.then(set);
    else if (c && c.Mat) set(c);
    else if (c) c.onRuntimeInitialized = () => set(c);
  };
  function checkReady() {
    const s = $('load-status');
    if (data && cv) { s.textContent = `Ready: ${data.cards.length.toLocaleString()} cards in the library.`; $('btn-start').disabled = false; }
    else s.textContent = !data ? 'Loading card library…' : 'Loading card scanner (first time takes a moment)…';
  }

  async function start() {
    try {
      audio = new (window.AudioContext || window.webkitAudioContext)();
      audio.resume();
    } catch (e) { /* no sound */ }
    try {
      const portrait = window.innerHeight > window.innerWidth;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false, video: { facingMode: { ideal: 'environment' },
          // Ask for the full-resolution picture in the phone's own orientation, so no rows get cropped.
          width: { ideal: portrait ? 1080 : 1920 }, height: { ideal: portrait ? 1920 : 1080 } } });
      video.srcObject = stream; await video.play();
    } catch (e) {
      $('load-status').textContent = 'Camera not available: ' + e.message + '. Allow camera access for this site in Safari (aA button → Website Settings → Camera).';
      return;
    }
    try { if (navigator.wakeLock) await navigator.wakeLock.request('screen'); } catch (e) { /* optional */ }
    $('start').classList.add('hidden');
    if (!settings.sheetUrl) setSheetStatus('Sheet: not set up (saved on phone)');
    toast(`Card library: ${data.cards.length.toLocaleString()} cards (built ${data.built})`, 3000);
  }
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible' && navigator.wakeLock && video.srcObject) {
      try { await navigator.wakeLock.request('screen'); } catch (e) { /* optional */ }
    }
  });

  // ---- settings & buttons ---------------------------------------------------
  function openSettings() {
    $('set-single').value = settings.singleMin;
    $('set-inventory').value = settings.inventoryMin;
    $('set-bundle').value = settings.bundlePct;
    $('set-show-sets').checked = settings.showSets;
    $('set-cute').value = settings.cuteList;
    $('set-sheet-url').value = settings.sheetUrl;
    $('set-sheet-token').value = settings.sheetToken;
    $('set-sound').checked = settings.sound;
    $('set-bulk-sound').checked = settings.bulkSound;
    $('log-count').textContent = `${log.length.toLocaleString()} cards saved on this phone` +
      (sheetQueue.length ? `, ${sheetQueue.length} waiting to send to the sheet.` : '.');
    $('settings').classList.remove('hidden');
  }
  function closeSettings() {
    const num = (id, min) => { const v = parseFloat($(id).value); return isNaN(v) || v < min ? null : v; };
    settings.singleMin = num('set-single', 0) ?? settings.singleMin;
    settings.inventoryMin = num('set-inventory', 0) ?? settings.inventoryMin;
    settings.bundlePct = num('set-bundle', 1) ?? settings.bundlePct;
    if (settings.inventoryMin > settings.singleMin) settings.inventoryMin = settings.singleMin;
    settings.showSets = $('set-show-sets').checked;
    settings.cuteList = $('set-cute').value.trim(); buildCute();
    queueSets();
    const url = $('set-sheet-url').value.trim();
    if (url !== settings.sheetUrl) { settings.sheetUrl = url; setSheetStatus(url ? 'Sheet: connecting' : 'Sheet: not set up (saved on phone)'); }
    settings.sheetToken = $('set-sheet-token').value.trim();
    settings.sound = $('set-sound').checked;
    settings.bulkSound = $('set-bulk-sound').checked;
    save('bs.settings', settings);
    $('settings').classList.add('hidden');
  }
  function downloadCsv() {
    const esc = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const csv = [COLUMNS.join(',')].concat(log.map(r => COLUMNS.map(c => esc(r[c])).join(','))).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `bulk-sorter-log-${stamp().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
  }
  function clearLog() {
    if (!confirm(`Delete all ${log.length} cards saved on this phone? Your Google Sheet is not affected.`)) return;
    log = []; sessionRows = []; save('bs.log', log); rebuildOwned();
    $('log-count').textContent = '0 cards saved on this phone.';
  }

  $('btn-start').onclick = start;
  $('btn-undo').onclick = undo;
  $('btn-keep').onclick = forceKeep;
  function applyMode() {
    $('btn-mode').textContent = isGrid() ? 'One card' : 'Grid';
    $('btn-keep').style.display = isGrid() ? 'none' : '';
    $('btn-excel').style.display = isGrid() ? '' : 'none';
    tracks = []; ghosts = [];
  }
  $('btn-mode').onclick = () => {
    settings.mode = isGrid() ? 'single' : 'grid'; save('bs.settings', settings); applyMode();
    toast(isGrid() ? 'Grid mode: lay out up to 25 cards, phone overhead. Green = set aside.' : 'One-card mode: fit a card in the corners.', 3500);
  };
  $('btn-excel').onclick = () => downloadExcel();
  $('btn-download-xlsx').onclick = () => downloadExcel();
  applyMode();

  // ---- Excel export -------------------------------------------------------------
  function loadScript(src) {
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  }
  async function downloadExcel() {
    if (!log.length) return toast('Nothing logged yet');
    try { if (!window.XLSX) { toast('Preparing Excel file…'); await loadScript('xlsx.full.min.js'); } }
    catch (e) { return toast('Could not load the Excel tool; use Settings → Download log (CSV)'); }
    const byNum = v => { const m = String(v).match(/\d+/); return m ? +m[0] : 1e9; };
    const rows = log.slice().sort((a, b) => String(a.Set).localeCompare(String(b.Set)) || byNum(a.Number) - byNum(b.Number));
    const cols = ['Set', 'Number', 'Card', 'Rarity', 'Variant', 'Price (USD)', 'Reverse holo price (USD)', 'Group', 'Cute',
      'Scanned at', 'TCGplayer', 'eBay sold listings', 'Card ID'];
    const sheetOf = rs => XLSX.utils.json_to_sheet(rs.map(r => Object.fromEntries(cols.map(c => [c, r[c] ?? (c === 'Group' ? rowGroup(r) : '')]))), { header: cols });
    const wb = XLSX.utils.book_new();
    // One row per different card, with how many copies you have.
    const qty = new Map();
    for (const r of rows) {
      const k = r['Card ID'];
      if (!qty.has(k)) qty.set(k, { r, n: 0 });
      qty.get(k).n++;
    }
    const invHead = ['Set', 'Number', 'Card', 'Rarity', 'Quantity', 'Price each (USD)', 'Total (USD)', 'Cute', 'TCGplayer'];
    const inv = [...qty.values()].map(({ r, n }) => {
      const p = typeof r['Price (USD)'] === 'number' ? r['Price (USD)'] : null;
      return [r.Set, r.Number, r.Card, r.Rarity, n, p ?? '', p != null ? Math.round(p * n * 100) / 100 : '', r.Cute || '', r.TCGplayer];
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([invHead, ...inv]), 'Inventory');
    XLSX.utils.book_append_sheet(wb, sheetOf(rows), 'All cards');
    XLSX.utils.book_append_sheet(wb, sheetOf(rows.filter(r => rowGroup(r).startsWith('Single'))), 'Set aside');
    XLSX.utils.book_append_sheet(wb, sheetOf(rows.filter(r => r.Cute === 'Yes')), 'Cute');
    const setHead = ['Set', 'Different cards owned', 'Cards in set', '% complete', 'Missing (count)', 'Missing card numbers',
      'Combined value (USD)', 'Bundle candidate', 'Total copies'];
    const copies = {}; rows.forEach(r => { copies[r.Set] = (copies[r.Set] || 0) + 1; });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([setHead, ...setsSnapshot().map(r => [...r, copies[r[0]] || 0])]), 'Sets');
    XLSX.writeFile(wb, `pokemon-cards-${stamp().slice(0, 10)}.xlsx`);
  }

  $('btn-reverse').onclick = () => {
    reverseMode = !reverseMode; $('btn-reverse').classList.toggle('on', reverseMode);
    toast(reverseMode ? 'Reverse holo mode ON: using reverse holo prices' : 'Reverse holo mode OFF');
  };
  $('btn-settings').onclick = openSettings;
  $('btn-close-settings').onclick = closeSettings;
  $('btn-download').onclick = downloadCsv;
  $('btn-clear').onclick = clearLog;

  loadData().catch(e => { $('load-status').textContent = 'Could not load the card library: ' + e.message; });
  if (window.cv) window.cvScriptLoaded();
  requestAnimationFrame(loop);
})();
