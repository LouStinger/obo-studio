'use strict';
/* OBO-Studio, Bilder: Bildspeicher (verkleinern, hochladen, holen, merken), Großansicht,
   Auswahl aus der Bibliothek und die Seite „Bilder“.
   Jedes Bild liegt zweimal im Repository: bilder/gross/<kennung>.jpg und bilder/klein/<kennung>.jpg.
   Name, Tags, Ordner und Notiz stehen in studio/bilder.json. Wo ein Bild im Text hängt, steht im Text selbst. */
(() => {
  const { esc, DOK } = OBO;
  const PFAD = { gross: 'bilder/gross/', klein: 'bilder/klein/' }, GROSS = 2400, KLEIN = 520;
  const B = () => OBO.verz.bilder;
  const adressen = { gross: new Map(), klein: new Map() }, laeuft = new Map();

  /* Zwischenspeicher im Browser, damit ein Bild nur einmal von GitHub geholt wird */
  const SPEICHER = 'obo-bilder';
  const speicher = () => ('caches' in window ? caches.open(SPEICHER).catch(() => null) : Promise.resolve(null));
  async function ausSpeicher(key) { const c = await speicher(), r = c && await c.match('/obo-bild/' + key); return r ? r.blob() : null; }
  async function inSpeicher(key, blob) { const c = await speicher(); if (c) c.put('/obo-bild/' + key, new Response(blob, { headers: { 'Content-Type': 'image/jpeg' } })).catch(() => {}); }
  async function ausSpeicherWeg(key) { const c = await speicher(); if (c) c.delete('/obo-bild/' + key).catch(() => {}); }

  let frei = 6; const schlange = [];
  const platz = () => frei > 0 ? (frei--, Promise.resolve()) : new Promise(f => schlange.push(f));
  const gib = () => { const n = schlange.shift(); if (n) n(); else frei++; };
  function adresse(id, gr = 'klein') {
    if (adressen[gr].has(id)) return Promise.resolve(adressen[gr].get(id));
    const key = gr + '/' + id;
    if (!laeuft.has(key)) laeuft.set(key, (async () => {
      try {
        let blob = await ausSpeicher(key);
        if (!blob) {
          await platz();
          try { blob = await OBO.lager.bild(PFAD[gr] + id + '.jpg'); } finally { gib(); }
          if (!blob) return '';
          inSpeicher(key, blob);
        }
        const u = URL.createObjectURL(blob); adressen[gr].set(id, u); return u;
      } catch (e) { return ''; }
    })().finally(() => laeuft.delete(key)));
    return laeuft.get(key);
  }
  /* Bild als HTML. Ist es schon geholt, steht es sofort da, sonst wird es nachgeladen, sobald es ins Bild kommt. */
  function html(id, klasse = '') {
    const b = B()[id];
    if (!b) return `<span class="bild fehlt ${klasse}" title="Dieses Bild gibt es nicht mehr"></span>`;
    const u = adressen.klein.get(id);
    return `<img class="bild ${klasse}" data-bild="${id}" ${u ? `src="${u}"` : ''} width="${b.breite}" height="${b.hoehe}" alt="${esc(b.name || '')}" draggable="false">`;
  }
  const sicht = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    sicht.unobserve(e.target);
    adresse(e.target.dataset.bild).then(u => { if (u) e.target.src = u; else e.target.classList.add('fehlt'); });
  }), { rootMargin: '400px' });
  let sucht = false;
  new MutationObserver(() => {
    if (sucht) return; sucht = true;
    requestAnimationFrame(() => {
      sucht = false;
      document.querySelectorAll('img[data-bild]:not([src]):not([data-l])').forEach(img => { img.dataset.l = '1'; sicht.observe(img); });
    });
  }).observe(document.body, { childList: true, subtree: true });

  /* Hochladen: im Browser verkleinern, dann beide Größen in einem Schritt ins Repository */
  function male(bm, max, guete) {
    const f = Math.min(1, max / Math.max(bm.width, bm.height));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bm.width * f)); c.height = Math.max(1, Math.round(bm.height * f));
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.imageSmoothingQuality = 'high'; x.drawImage(bm, 0, 0, c.width, c.height);
    return new Promise((f2, n) => c.toBlob(b => b ? f2({ blob: b, breite: c.width, hoehe: c.height }) : n(new Error('leer')), 'image/jpeg', guete));
  }
  async function bereite(datei) {
    const bm = await createImageBitmap(datei);
    try { return { gross: await male(bm, GROSS, .9), klein: await male(bm, KLEIN, .8) }; } finally { bm.close(); }
  }
  const b64 = blob => new Promise((f, n) => { const r = new FileReader(); r.onload = () => f(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = n; r.readAsDataURL(blob); });
  const kennung = () => { let id; do id = Date.now().toString(36) + Math.random().toString(36).slice(2, 5); while (B()[id]); return id; };
  const istBild = f => f && (/^image\//.test(f.type) || /\.(jpe?g|png|gif|webp|avif|heic|heif|bmp)$/i.test(f.name || ''));

  async function nimm(dateien, { ordner = '', tags = [], inspire = false } = {}) {
    const liste = [...dateien].filter(istBild);
    if (!liste.length) { OBO.melde('Darin ist kein Bild.'); return []; }
    const ids = []; let schlecht = 0, erledigt = 0;
    OBO.beschaeftigt++;
    OBO.status(liste.length === 1 ? 'Lädt Bild hoch …' : `Lädt ${liste.length} Bilder hoch …`);
    try {
      for (let i = 0; i < liste.length; i += 6) {
        const teil = [];
        for (const f of liste.slice(i, i + 6)) {
          try { teil.push(Object.assign(await bereite(f), { id: kennung() + teil.length, name: (f.name || '').replace(/\.[a-z0-9]+$/i, '').replace(/^image$/i, '') || 'Bild' })); }
          catch (e) { schlecht++; }
        }
        if (!teil.length) continue;
        const stapel = [];
        for (const t of teil) stapel.push({ pfad: PFAD.gross + t.id + '.jpg', b64: await b64(t.gross.blob) }, { pfad: PFAD.klein + t.id + '.jpg', b64: await b64(t.klein.blob) });
        const bisher = erledigt;
        await OBO.lager.stapel(stapel, teil.length === 1 ? 'Studio: Bild ' + teil[0].name : `Studio: ${teil.length} Bilder`,
          n => { if (liste.length > 1) OBO.status(`Lädt Bild ${Math.min(liste.length, bisher + Math.ceil(n / 2))} von ${liste.length} hoch …`); });
        erledigt += teil.length;
        for (const t of teil) {
          B()[t.id] = Object.assign({ name: t.name, breite: t.gross.breite, hoehe: t.gross.hoehe, datum: new Date().toISOString(), tags: [...tags], ordner }, inspire ? { inspire: true } : {});
          adressen.gross.set(t.id, URL.createObjectURL(t.gross.blob)); adressen.klein.set(t.id, URL.createObjectURL(t.klein.blob));
          inSpeicher('gross/' + t.id, t.gross.blob); inSpeicher('klein/' + t.id, t.klein.blob);
          ids.push(t.id);
        }
        OBO.setzeBilder();
      }
    } catch (e) {
      OBO.status('Hochladen hat nicht geklappt', true);
      OBO.melde('Hochladen hat nicht geklappt: ' + e.message, 7000);
      if (e instanceof OBO.Abgewiesen) OBO.anmelden(e.message);
    } finally { OBO.beschaeftigt--; }
    if (schlecht) OBO.melde(schlecht === 1 ? 'Ein Bild konnte der Browser nicht lesen.' : `${schlecht} Bilder konnte der Browser nicht lesen.`, 6000);
    return ids;
  }
  function waehle(opt = {}) {           // opt.eins: nur ein Bild
    return new Promise(fertig => {
      const ein = document.createElement('input'); ein.type = 'file'; ein.accept = 'image/*'; ein.multiple = !opt.eins;
      ein.onchange = async () => fertig(ein.files.length ? await nimm(ein.files, opt) : []);
      ein.oncancel = () => fertig([]);
      ein.click();
    });
  }

  /* Wo hängt welches Bild? Gelesen aus den beiden Textdateien, in der Reihenfolge der Geschichte. */
  let merk = { a: null, d: null, wert: null };
  function nutzung() {
    if (merk.a === DOK.abriss.text && merk.d === DOK.drehbuch.text) return merk.wert;
    const orte = new Map(), folge = [];
    const merke = (id, o) => { if (!orte.has(id)) orte.set(id, []); orte.get(id).push(o); folge.push(Object.assign({ id }, o)); };
    let bt = 'Überblick', bereich = 'ueberblick', kap = null, imAbriss = false;
    DOK.abriss.text.split('\n').forEach(l => {
      const h = l.match(/^## (.+?)\s*$/);
      if (h) { imAbriss = h[1] === 'Abriss'; bt = h[1]; bereich = OBO.slug(h[1]); kap = null; return; }
      const k = imAbriss && l.match(/^\*\*(\d+)\. (.*?)\*\*/);
      if (k) kap = { nr: +k[1], titel: k[2].replace(/\.$/, '') };
      const ids = OBO.bilderIn(l); if (!ids.length) return;
      if (imAbriss && kap) {
        const t = l.match(/^- (?:◆\s*)?\*\*(.+?)\*\*/);
        const stelle = k ? 'Kapitelbild' : t ? t[1].replace(/\.$/, '') : OBO.plain(l.slice(2)).trim().slice(0, 48);
        ids.forEach(id => merke(id, { gruppe: 'Zeitleiste', teil: `${kap.nr}. ${kap.titel}`, stelle, ziel: `#/zeitleiste/kap/${kap.nr}` }));
      } else if (!bereich.startsWith('neu-in-fassung')) {
        const stelle = OBO.plain(l).replace(/^[-|\s◆]+/, '').split(/[|:]/)[0].trim().slice(0, 48);     // der fette Anfang oder der Name in der Tabelle
        ids.forEach(id => merke(id, { gruppe: 'Grundregeln', teil: bt, stelle, ziel: `#/grundregeln/${bereich}` }));
      }
    });
    let dk = null, szene = '';
    DOK.drehbuch.text.split('\n').forEach(l => {
      const h = l.match(/^## (.+?)\s*$/);
      if (h) { const nr = h[1].match(/^(\d+)\./); dk = { titel: h[1], id: nr ? nr[1] : OBO.slug(h[1]) }; szene = ''; return; }
      const t = OBO.ohneFarben(l).replace(/\*\*/g, '').trim();
      if (/^[^a-zäöüß,.]{4,}([,.] .*)?:$/.test(t) && /[A-ZÄÖÜ]/.test(t)) szene = t.slice(0, -1);
      OBO.bilderIn(l).forEach(id => merke(id, { gruppe: 'Drehbuch', teil: dk ? dk.titel : 'Titelseite', stelle: szene, ziel: `#/drehbuch/${dk ? dk.id : 'titel'}` }));
    });
    merk = { a: DOK.abriss.text, d: DOK.drehbuch.text, wert: { orte, folge } };
    return merk.wert;
  }

  /* Marken bestimmter Bilder aus einem Text nehmen. Zeilen, die nur aus der Marke bestanden, fallen weg. */
  function streiche(text, ids) {
    const re = new RegExp('[ \\t]*!\\[[^\\]]*\\]\\(bild:(?:' + ids.join('|') + ')\\)', 'g');
    const aus = []; let schlucke = false;
    for (const l of text.split('\n')) {
      if (schlucke && l === '') { schlucke = false; continue; }
      schlucke = false;
      const n = l.includes('](bild:') ? l.replace(re, '') : l;
      if (n !== l && /^(-\s*(◆\s*)?)?$/.test(n.trim())) { schlucke = aus.length > 0 && aus[aus.length - 1] === ''; continue; }
      aus.push(n);
    }
    return aus.join('\n');
  }
  const alleTags = () => { const m = new Map(); Object.values(B()).forEach(b => (b.tags || []).forEach(t => m.set(t, (m.get(t) || 0) + 1))); return [...m].sort((x, y) => x[0].localeCompare(y[0], 'de')); };
  const tagVorschlaege = () => [...new Set([...alleTags().map(t => t[0]), ...(OBO.daten.straenge || []).map(s => s.name)])];
  const tagSauber = t => t.trim().replace(/^#+/, '').replace(/\s+/g, ' ');

  async function loesche(ids) {
    ids = ids.filter(id => B()[id]); if (!ids.length) return false;
    const N = nutzung(), stellen = ids.reduce((s, id) => s + (N.orte.get(id) || []).length, 0);
    const ok = await OBO.frage({
      titel: ids.length === 1 ? 'Bild löschen' : `${ids.length} Bilder löschen`,
      text: (stellen ? (stellen === 1 ? 'Es hängt an einer Stelle im Text und verschwindet auch dort. ' : `Sie hängen an ${stellen} Stellen im Text und verschwinden auch dort. `) : '') + '„Rückgängig“ holt gelöschte Bilder nicht zurück.',
      ja: 'Löschen', gefahr: true,
    });
    if (!ok) return false;
    if (stellen) { OBO.merken(); OBO.setze('abriss', streiche(DOK.abriss.text, ids)); OBO.setze('drehbuch', streiche(DOK.drehbuch.text, ids)); }
    ids.forEach(id => {
      delete B()[id];
      for (const gr of ['gross', 'klein']) { const u = adressen[gr].get(id); if (u) URL.revokeObjectURL(u); adressen[gr].delete(id); ausSpeicherWeg(gr + '/' + id); }
    });
    OBO.setzeBilder();
    OBO.beschaeftigt++;
    OBO.lager.stapel(ids.flatMap(id => [{ pfad: PFAD.gross + id + '.jpg', weg: true }, { pfad: PFAD.klein + id + '.jpg', weg: true }]), ids.length === 1 ? 'Studio: Bild gelöscht' : `Studio: ${ids.length} Bilder gelöscht`)
      .catch(e => OBO.melde('Die Bilddateien ließen sich nicht löschen: ' + e.message, 6000)).finally(() => { OBO.beschaeftigt--; });
    return true;
  }

  /* ---------- Großansicht ----------
     ktx.karten (Figuren): zu jedem Bild { titel, text }. Statt der Bildangaben steht dann das daneben,
     und ktx.tausche / ktx.entferne bekommen die Karte. */
  let lb = null;
  function gross(ids, start = 0, ktx = {}) {
    ids = ids.filter(id => B()[id]); if (!ids.length) return;
    if (lb) lb.d.close();
    const d = document.createElement('dialog');
    d.className = 'lb';
    d.innerHTML = `<div class="lb-buehne"><img class="lb-bild" alt="">
      <button class="lb-nav lb-vor" data-schritt="-1" aria-label="Vorheriges Bild">‹</button>
      <button class="lb-nav lb-weiter" data-schritt="1" aria-label="Nächstes Bild">›</button>
      <span class="lb-zahl"></span></div>
      <aside class="lb-seite"></aside><button class="lb-zu" data-zu>Schließen</button>`;
    document.body.appendChild(d);
    const meins = lb = { d, ids, i: Math.max(0, Math.min(start, ids.length - 1)), ktx, geaendert: false };
    const seite = d.querySelector('.lb-seite'), img = d.querySelector('.lb-bild');
    const zu = () => d.close();
    function zeig() {
      const id = meins.ids[meins.i], b = B()[id];
      if (!b) return zu();
      img.alt = b.name || ''; img.width = b.breite; img.height = b.hoehe;
      img.src = adressen.gross.get(id) || adressen.klein.get(id) || '';
      img.classList.toggle('vorlaeufig', !adressen.gross.has(id));
      adresse(id, 'gross').then(u => { if (u && lb === meins && meins.ids[meins.i] === id) { img.src = u; img.classList.remove('vorlaeufig'); } });
      d.querySelector('.lb-zahl').textContent = meins.ids.length > 1 ? `${meins.i + 1} von ${meins.ids.length}` : '';
      d.querySelectorAll('.lb-nav').forEach(k => { k.hidden = meins.ids.length < 2; });
      if (ktx.karten) {
        const k = ktx.karten[meins.i];
        seite.innerHTML = `<h2 class="lb-titel">${esc(k.titel)}</h2>${k.text}<div class="knoepfe"><button data-tausch>Anderes Bild</button><button data-ab>Bild abnehmen</button></div>`;
        seite.scrollTop = 0;
        return;
      }
      const orte = nutzung().orte.get(id) || [], wahl = b.inspire ? (b.ordner || '·') : '';
      seite.innerHTML = `<label class="feld"><span>Name</span><input type="text" autocomplete="off" data-f="name" value="${esc(b.name || '')}"></label>
        <label class="feld"><span>Notiz</span><textarea rows="2" autocomplete="off" data-f="notiz">${esc(b.notiz || '')}</textarea></label>
        <div class="feld"><span>Tags</span><div class="chips">${(b.tags || []).map(t => `<span class="chip">#${esc(t)}<button data-tagweg="${esc(t)}" aria-label="Tag ${esc(t)} entfernen">×</button></span>`).join('')}
          <input type="text" data-tagneu placeholder="Tag hinzufügen" list="lbtags" autocomplete="off"></div>
          <datalist id="lbtags">${tagVorschlaege().filter(t => !(b.tags || []).includes(t)).map(t => `<option value="${esc(t)}">`).join('')}</datalist></div>
        <label class="feld"><span>Inspire</span><select data-f="ordner">
          <option value="" ${wahl === '' ? 'selected' : ''}>nicht in Inspire</option>
          <option value="·" ${wahl === '·' ? 'selected' : ''}>Inspire, ohne Ordner</option>
          ${OBO.verz.ordner.map(o => `<option value="${esc(o)}" ${wahl === o ? 'selected' : ''}>Inspire · ${esc(o)}</option>`).join('')}
          <option value="+">Neuer Ordner …</option></select></label>
        <div class="feld lb-orte"><span>Verwendet in</span>${orte.length ? orte.map(o => `<a href="${o.ziel}">${esc([...new Set([o.gruppe, o.teil, o.stelle])].filter(Boolean).join(' · '))}</a>`).join('') : '<p>Noch an keiner Stelle im Text.</p>'}</div>
        <div class="knoepfe">${ktx.entferne ? '<button data-ab>Von dieser Stelle nehmen</button>' : ''}${ktx.zuerst && meins.i > 0 ? '<button data-zuerst>Als erstes Bild</button>' : ''}<button class="gefahr" data-loesche>Bild löschen</button></div>
        <p class="lb-info">${b.breite} × ${b.hoehe} px · hochgeladen ${new Date(b.datum).toLocaleDateString('de-AT')}</p>`;
    }
    const schritt = n => { meins.i = (meins.i + n + meins.ids.length) % meins.ids.length; zeig(); };
    const weg = id => { meins.ids = meins.ids.filter(x => x !== id); if (!meins.ids.length) return zu(); meins.i = Math.min(meins.i, meins.ids.length - 1); zeig(); };
    d.addEventListener('click', async e => {
      const z = s => e.target.closest(s), id = meins.ids[meins.i], b = B()[id];
      let el;
      if (e.target === d || e.target.classList.contains('lb-buehne') || z('[data-zu]')) return zu();
      if (z('a')) return zu();
      if ((el = z('[data-schritt]'))) return schritt(+el.dataset.schritt);
      if ((el = z('[data-tagweg]'))) { b.tags = b.tags.filter(t => t !== el.dataset.tagweg); OBO.setzeBilder(); meins.geaendert = true; return zeig(); }
      if (ktx.karten && z('[data-tausch]')) {
        const k = ktx.karten[meins.i], neu = await ktx.tausche(k);
        if (neu && lb === meins) { meins.ids[ktx.karten.indexOf(k)] = neu; zeig(); }
        return;
      }
      if (ktx.karten && z('[data-ab]')) {
        if (!ktx.entferne(ktx.karten[meins.i])) return;
        ktx.karten.splice(meins.i, 1); meins.ids.splice(meins.i, 1);
        if (!meins.ids.length) return zu();
        meins.i = Math.min(meins.i, meins.ids.length - 1); return zeig();
      }
      if (z('[data-ab]')) { ktx.entferne(id); return weg(id); }
      if (z('[data-zuerst]')) { ktx.zuerst(id); meins.ids = [id, ...meins.ids.filter(x => x !== id)]; meins.i = 0; return zeig(); }
      if (z('[data-loesche]') && await loesche([id])) { meins.geaendert = true; weg(id); }
    });
    seite.addEventListener('input', e => {
      const f = e.target.dataset.f, b = B()[meins.ids[meins.i]];
      if (f !== 'name' && f !== 'notiz') return;
      if (e.target.value.trim()) b[f] = e.target.value; else if (f === 'notiz') delete b.notiz; else b.name = '';
      OBO.setzeBilder(); meins.geaendert = true;
    });
    seite.addEventListener('change', async e => {
      const b = B()[meins.ids[meins.i]];
      if (e.target.dataset.f === 'ordner') {
        let w = e.target.value;
        if (w === '+') { w = await OBO.frage({ titel: 'Neuer Ordner', feld: 'Name des Ordners', ja: 'Anlegen' }); if (!w) return zeig(); if (!OBO.verz.ordner.includes(w)) OBO.verz.ordner.push(w); }
        if (w === '') { delete b.inspire; b.ordner = ''; } else { b.inspire = true; b.ordner = w === '·' ? '' : w; }
        OBO.setzeBilder(); meins.geaendert = true; zeig();
      } else if ('tagneu' in e.target.dataset) tagDazu(e.target);
    });
    function tagDazu(feld) {
      const b = B()[meins.ids[meins.i]], neu = feld.value.split(',').map(tagSauber).filter(t => t && !(b.tags || []).includes(t));
      if (!neu.length) return;
      b.tags = [...(b.tags || []), ...neu]; OBO.setzeBilder(); meins.geaendert = true; zeig();
      seite.querySelector('[data-tagneu]').focus();
    }
    d.addEventListener('keydown', e => {
      const imFeld = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
      if (e.key === 'Enter' && 'tagneu' in e.target.dataset) { e.preventDefault(); return tagDazu(e.target); }
      if (imFeld || meins.ids.length < 2) return;
      if (e.key === 'ArrowLeft') schritt(-1); else if (e.key === 'ArrowRight') schritt(1);
    });
    d.addEventListener('close', () => { d.remove(); if (lb === meins) lb = null; if (meins.geaendert) OBO.neu('bild'); });
    d.showModal(); zeig(); d.querySelector('.lb-zu').focus();
  }

  /* ---------- Kacheln: gemeinsame Darstellung für Bibliothek und Auswahlfenster ---------- */
  function kachel(id, { gewaehlt = false, zeile = '', ziel = '' } = {}) {
    const b = B()[id]; if (!b) return '';
    return `<figure class="kachel ${gewaehlt ? 'gew' : ''}" data-id="${id}" draggable="true" tabindex="0" style="--v:${(b.breite / b.hoehe).toFixed(3)}" title="${esc(b.name || '')}">
      <div class="rahmen">${html(id)}<button class="haken" data-haken aria-label="Auswählen" aria-pressed="${gewaehlt}"></button>
      ${(b.tags || []).length ? `<span class="ktags">${b.tags.map(t => `<i>#${esc(t)}</i>`).join('')}</span>` : ''}</div>
      ${zeile ? `<figcaption>${ziel ? `<a href="${ziel}">${esc(zeile)}</a>` : esc(zeile)}</figcaption>` : ''}</figure>`;
  }
  function passt(id, suche, tags) {
    const b = B()[id]; if (!b) return false;
    if (tags && tags.size && ![...tags].every(t => (b.tags || []).includes(t))) return false;
    if (!suche) return true;
    const heu = [b.name, b.notiz, b.ordner, ...(b.tags || [])].join(' ').toLowerCase();
    return suche.toLowerCase().split(/\s+/).every(w => heu.includes(w));
  }
  const neueste = (x, y) => (B()[y].datum || '').localeCompare(B()[x].datum || '') || y.localeCompare(x);

  /* ---------- Bild hinzufügen: aus der Bibliothek wählen oder neu hochladen ---------- */
  function hinzu(opt = {}) {
    if (!Object.keys(B()).length) return waehle(opt);
    return new Promise(fertig => {
      const d = document.createElement('dialog');
      d.className = 'wahlfenster';
      d.innerHTML = `<div class="wf-kopf"><h2>Bild hinzufügen</h2><input type="search" placeholder="Suchen: Name, Tag, Ordner" aria-label="Suchen">
          <button class="haupt" data-hoch>Vom Gerät hochladen</button><button data-zu>Abbrechen</button></div>
        <div class="wf-tags"></div><div class="wf-liste"><div class="kacheln"></div></div>
        <div class="wf-fuss"><span class="wf-zahl">${opt.eins ? 'Bild anklicken oder ein neues' : 'Bilder anklicken oder neue'} in dieses Fenster ziehen.</span><button class="haupt" data-ok disabled>Übernehmen</button></div>`;
      document.body.appendChild(d);
      const wahl = [], tags = new Set(), raster = d.querySelector('.kacheln'), feld = d.querySelector('input');
      let ergebnis = [];
      function zeichne() {
        const ids = Object.keys(B()).filter(id => passt(id, feld.value.trim(), tags)).sort(neueste);
        raster.innerHTML = ids.map(id => kachel(id, { gewaehlt: wahl.includes(id) })).join('') || '<p class="leer">Nichts gefunden.</p>';
        d.querySelector('.wf-tags').innerHTML = alleTags().map(([t, n]) => `<button data-tag="${esc(t)}" aria-pressed="${tags.has(t)}">#${esc(t)} <span>${n}</span></button>`).join('');
        d.querySelector('[data-ok]').disabled = !wahl.length;
        d.querySelector('[data-ok]').textContent = wahl.length > 1 ? `${wahl.length} Bilder übernehmen` : 'Übernehmen';
      }
      const ende = ids => { ergebnis = ids; d.close(); };
      d.addEventListener('click', async e => {
        const z = s => e.target.closest(s); let el;
        if (e.target === d || z('[data-zu]')) return ende([]);
        if (z('[data-ok]')) return ende(wahl);
        if (z('[data-hoch]')) { const neu = await waehle(opt); if (neu.length) ende(opt.eins ? neu : [...wahl, ...neu]); return; }
        if ((el = z('[data-tag]'))) { tags.has(el.dataset.tag) ? tags.delete(el.dataset.tag) : tags.add(el.dataset.tag); return zeichne(); }
        if ((el = z('.kachel'))) { const id = el.dataset.id, i = wahl.indexOf(id); if (i >= 0) wahl.splice(i, 1); else { if (opt.eins) wahl.length = 0; wahl.push(id); } zeichne(); }
      });
      d.addEventListener('dblclick', e => { const el = e.target.closest('.kachel'); if (el) ende([el.dataset.id]); });
      d.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('kachel')) { e.preventDefault(); e.target.click(); } });
      feld.addEventListener('input', zeichne);
      d.addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); e.stopPropagation(); } });
      d.addEventListener('drop', async e => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault(); e.stopPropagation();
        const neu = await nimm(opt.eins ? [...e.dataTransfer.files].filter(istBild).slice(0, 1) : e.dataTransfer.files, opt); if (neu.length) ende(opt.eins ? neu : [...wahl, ...neu]);
      });
      d.addEventListener('close', () => { d.remove(); fertig(ergebnis); });
      zeichne(); d.showModal();
    });
  }

  OBO.bild = {
    html, adresse, nimm, waehle, hinzu, gross, nutzung, streiche, loesche, istBild,
    mitDateien: e => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files'),
    async vergiss() { if ('caches' in window) await caches.delete(SPEICHER).catch(() => {}); },
  };

  /* ---------- Seite „Bilder“: die Bibliothek ---------- */
  const root = document.createElement('div');
  root.className = 'bib';
  root.innerHTML = `<nav class="seitenliste bibnav" aria-label="Bereiche der Bibliothek"></nav>
    <div class="bibhaupt"><header class="bibkopf"></header><div class="bibliste"></div></div><div class="fallziel" hidden>Bilder hier loslassen</div>`;
  const nav = root.querySelector('.bibnav'), kopf = root.querySelector('.bibkopf'), listeEl = root.querySelector('.bibliste'), fallziel = root.querySelector('.fallziel');
  const tools = document.createElement('div');
  tools.className = 'toolreihe';
  tools.innerHTML = `<input type="search" class="suche" placeholder="Suchen: Name, Tag, Notiz" aria-label="Bilder suchen">
    <select data-sortierung aria-label="Reihenfolge"><option value="neu">Neueste zuerst</option><option value="alt">Älteste zuerst</option><option value="name">Nach Name</option></select>
    <div class="seg" role="group" aria-label="Größe der Kacheln"><button data-gr="130">Klein</button><button data-gr="190">Mittel</button><button data-gr="280">Groß</button></div>
    <button class="haupt" data-hoch>Bilder hochladen</button>`;
  let art = 'alle', ordner = null, suche = '', sortierung = 'neu', groesse = 190, anker = null, sichtbar = [];
  const tagFilter = new Set(), auswahl = new Set();
  try { groesse = +localStorage.getItem('obo-kachel') || 190; } catch (e) {}

  const zielFuerNeue = () => ({ inspire: true, ordner: art === 'inspire' && ordner ? ordner : '', tags: [...tagFilter] });
  function ordne(ids) {
    if (sortierung === 'name') return ids.sort((x, y) => (B()[x].name || '').localeCompare(B()[y].name || '', 'de', { numeric: true }));
    ids.sort(neueste); return sortierung === 'alt' ? ids.reverse() : ids;
  }
  function zeichne() {
    const b = B(), N = nutzung(), alle = Object.keys(b);
    [...auswahl].forEach(id => { if (!b[id]) auswahl.delete(id); });
    [...tagFilter].forEach(t => { if (!alle.some(id => (b[id].tags || []).includes(t))) tagFilter.delete(t); });
    if (art === 'inspire' && ordner && !OBO.verz.ordner.includes(ordner)) ordner = null;
    const insp = alle.filter(id => b[id].inspire), lose = alle.filter(id => !b[id].inspire && !N.orte.has(id));
    const imStudio = new Set(N.folge.filter(f => b[f.id]).map(f => f.id)).size;
    const punkt = (href, name, n, an, extra = '') => `<a href="${href}" ${an ? 'aria-current="page"' : ''} ${extra}><span>${esc(name)}</span><span class="w">${n}</span></a>`;
    nav.innerHTML = punkt('#/bilder', 'Alle Bilder', alle.length, art === 'alle') +
      punkt('#/bilder/studio', 'Im Studio verwendet', imStudio, art === 'studio') +
      punkt('#/bilder/inspire', 'Inspire', insp.length, art === 'inspire' && ordner === null, 'data-ziel="inspire"') +
      OBO.verz.ordner.map(o => punkt('#/bilder/inspire/' + encodeURIComponent(o), o, insp.filter(id => b[id].ordner === o).length, art === 'inspire' && ordner === o, `class="unter" data-ziel="ordner:${esc(o)}"`)).join('') +
      `<button class="neu" data-neuordner>Ordner anlegen</button>` +
      (lose.length || art === 'lose' ? punkt('#/bilder/lose', 'Ohne Platz', lose.length, art === 'lose') : '') +
      `<h3>Tags</h3><div class="tagliste">${alleTags().map(([t, n]) => `<button data-tag="${esc(t)}" data-ziel="tag:${esc(t)}" aria-pressed="${tagFilter.has(t)}">#${esc(t)} <span>${n}</span></button>`).join('') || '<p>Noch keine. Tags vergibst du in der Großansicht oder für eine Auswahl.</p>'}</div>`;

    const titel = art === 'alle' ? 'Alle Bilder' : art === 'studio' ? 'Im Studio verwendet' : art === 'lose' ? 'Ohne Platz' : ordner ? 'Inspire · ' + ordner : 'Inspire';
    let h = '';
    if (art === 'studio') {
      const folge = N.folge.filter(f => passt(f.id, suche, tagFilter));
      sichtbar = folge.map(f => f.id);
      let gruppe = null;
      folge.forEach(f => {
        const g = f.gruppe + ' · ' + f.teil;
        if (g !== gruppe) { h += (gruppe ? '</div></section>' : '') + `<section class="bgruppe"><h3><a href="${f.ziel}">${f.gruppe === f.teil ? '' : esc(f.gruppe) + ' '}<b>${esc(f.teil)}</b></a></h3><div class="kacheln mitzeile">`; gruppe = g; }
        h += kachel(f.id, { gewaehlt: auswahl.has(f.id), zeile: f.stelle || ' ', ziel: f.ziel });
      });
      if (gruppe) h += '</div></section>';
      else h = `<p class="leer">${N.folge.length ? 'Nichts gefunden.' : 'Noch hängt kein Bild im Text. Im Drehbuch und in den Grundregeln lässt sich an jede Stelle ein Bild setzen: Bild aus dem Finder auf die Stelle ziehen, oder dort auf „Bild hochladen“ oder „Bild“ klicken.'}</p>`;
    } else {
      let ids = art === 'inspire' ? insp.filter(id => ordner === null || b[id].ordner === ordner) : art === 'lose' ? lose : alle;
      const gesamt = ids.length;
      ids = ordne(ids.filter(id => passt(id, suche, tagFilter)));
      sichtbar = ids;
      h = ids.length ? `<div class="kacheln">${ids.map(id => kachel(id, { gewaehlt: auswahl.has(id) })).join('')}</div>`
        : `<p class="leer">${gesamt ? 'Nichts gefunden.' : art === 'lose' ? 'Alle Bilder haben einen Platz.' : 'Hier ist noch kein Bild. Zieh Bilder aus dem Finder in dieses Fenster, füg eins aus der Zwischenablage ein (Cmd+V) oder klick auf „Bilder hochladen“.'}</p>`;
    }
    listeEl.innerHTML = h;
    listeEl.style.setProperty('--kh', groesse + 'px');

    const n = auswahl.size;
    kopf.innerHTML = `<h2>${esc(titel)}${[...tagFilter].map(t => ` <span class="chip">#${esc(t)}<button data-tag="${esc(t)}" aria-label="Filter ${esc(t)} aufheben">×</button></span>`).join('')}</h2>` +
      (n ? `<div class="auswahlleiste"><b>${n} ausgewählt</b><button data-tun="tagplus">Tag vergeben</button><button data-tun="tagminus">Tag entfernen</button>
          <select data-tun="ordner" aria-label="In Ordner legen"><option value="?">In Inspire legen …</option><option value="·">Inspire, ohne Ordner</option>${OBO.verz.ordner.map(o => `<option value="${esc(o)}">Inspire · ${esc(o)}</option>`).join('')}<option value="+">Neuer Ordner …</option><option value="">Aus Inspire nehmen</option></select>
          <button class="gefahr" data-tun="loesche">Löschen</button><button data-tun="keine">Auswahl aufheben</button></div>`
        : `<div class="auswahlleiste still">${art === 'inspire' && ordner ? '<button data-tun="ordnername">Ordner umbenennen</button><button data-tun="ordnerweg">Ordner auflösen</button>' : ''}${tagFilter.size === 1 ? '<button data-tun="tagname">Tag umbenennen</button><button data-tun="tagweg">Tag überall entfernen</button>' : ''}${sichtbar.length ? '<button data-tun="alle">Alle auswählen</button>' : ''}</div>`);
    tools.querySelectorAll('[data-gr]').forEach(k => k.setAttribute('aria-pressed', +k.dataset.gr === groesse));
  }

  function waehleAus(id, bereich) {
    if (bereich && anker && sichtbar.includes(anker)) {
      const a = sichtbar.indexOf(anker), z = sichtbar.indexOf(id);
      sichtbar.slice(Math.min(a, z), Math.max(a, z) + 1).forEach(x => auswahl.add(x));
    } else { auswahl.has(id) ? auswahl.delete(id) : auswahl.add(id); anker = id; }
    zeichne();
  }
  function lege(ids, ziel) {            // ziel: 'inspire', 'ordner:Name', 'tag:Name', '' (aus Inspire nehmen)
    ids.forEach(id => {
      const b = B()[id]; if (!b) return;
      if (ziel.startsWith('tag:')) { const t = ziel.slice(4); if (!(b.tags || []).includes(t)) b.tags = [...(b.tags || []), t]; }
      else if (ziel === '') { delete b.inspire; b.ordner = ''; }
      else { b.inspire = true; b.ordner = ziel.startsWith('ordner:') ? ziel.slice(7) : ''; }
    });
    OBO.setzeBilder(); zeichne();
  }
  async function neuerOrdner() {
    const name = await OBO.frage({ titel: 'Neuer Ordner', feld: 'Name des Ordners', ja: 'Anlegen' });
    if (!name) return null;
    if (!OBO.verz.ordner.includes(name)) { OBO.verz.ordner.push(name); OBO.verz.ordner.sort((x, y) => x.localeCompare(y, 'de')); OBO.setzeBilder(); }
    return name;
  }

  root.addEventListener('click', async e => {
    const z = s => e.target.closest(s); let el;
    if ((el = z('[data-tag]'))) { e.preventDefault(); tagFilter.has(el.dataset.tag) ? tagFilter.delete(el.dataset.tag) : tagFilter.add(el.dataset.tag); return zeichne(); }
    if (z('[data-neuordner]')) { const name = await neuerOrdner(); if (name) location.hash = '#/bilder/inspire/' + encodeURIComponent(name); return zeichne(); }
    if ((el = z('button[data-tun]'))) {
      const tun = el.dataset.tun, ids = [...auswahl], b = B();
      if (tun === 'keine') auswahl.clear();
      else if (tun === 'alle') sichtbar.forEach(id => auswahl.add(id));
      else if (tun === 'loesche') { if (await loesche(ids)) auswahl.clear(); }
      else if (tun === 'tagplus') {
        const t = await OBO.frage({ titel: 'Tag vergeben', feld: 'Tag (mehrere mit Komma)', ja: 'Vergeben', liste: tagVorschlaege() });
        if (t) t.split(',').map(tagSauber).filter(Boolean).forEach(x => lege(ids, 'tag:' + x));
      } else if (tun === 'tagminus') {
        const da = [...new Set(ids.flatMap(id => b[id].tags || []))];
        if (!da.length) return OBO.melde('Die Auswahl hat keine Tags.');
        const t = await OBO.frage({ titel: 'Tag entfernen', feld: 'Welcher Tag?', wert: da.length === 1 ? da[0] : '', ja: 'Entfernen', liste: da });
        if (t) { ids.forEach(id => { b[id].tags = (b[id].tags || []).filter(x => x !== tagSauber(t)); }); OBO.setzeBilder(); }
      } else if (tun === 'ordnername') {
        const neu = await OBO.frage({ titel: 'Ordner umbenennen', feld: 'Name des Ordners', wert: ordner, ja: 'Umbenennen' });
        if (neu && neu !== ordner) {
          Object.values(b).forEach(x => { if (x.ordner === ordner) x.ordner = neu; });
          OBO.verz.ordner = [...new Set(OBO.verz.ordner.map(o => o === ordner ? neu : o))].sort((x, y) => x.localeCompare(y, 'de'));
          OBO.setzeBilder(); ordner = neu; history.replaceState(null, '', '#/bilder/inspire/' + encodeURIComponent(neu));
        }
      } else if (tun === 'ordnerweg') {
        if (await OBO.frage({ titel: 'Ordner auflösen', text: `Die Bilder aus „${ordner}“ bleiben in Inspire, nur der Ordner verschwindet.`, ja: 'Auflösen' })) {
          Object.values(b).forEach(x => { if (x.ordner === ordner) x.ordner = ''; });
          OBO.verz.ordner = OBO.verz.ordner.filter(o => o !== ordner); OBO.setzeBilder();
          ordner = null; history.replaceState(null, '', '#/bilder/inspire');
        }
      } else if (tun === 'tagname' || tun === 'tagweg') {
        const alt = [...tagFilter][0];
        const neu = tun === 'tagweg' ? (await OBO.frage({ titel: 'Tag entfernen', text: `#${alt} wird von allen Bildern genommen. Die Bilder bleiben.`, ja: 'Entfernen' }) ? '' : null)
          : tagSauber(await OBO.frage({ titel: 'Tag umbenennen', feld: 'Neuer Name', wert: alt, ja: 'Umbenennen' }) || '') || null;
        if (neu !== null && neu !== alt) {
          Object.values(b).forEach(x => { if ((x.tags || []).includes(alt)) x.tags = [...new Set(x.tags.map(t => t === alt ? neu : t).filter(Boolean))]; });
          OBO.setzeBilder(); tagFilter.clear(); if (neu) tagFilter.add(neu);
        }
      }
      return zeichne();
    }
    if (z('figcaption a')) return;
    if ((el = z('.kachel'))) {
      const id = el.dataset.id;
      if (z('[data-haken]') || e.metaKey || e.ctrlKey || e.shiftKey) return waehleAus(id, e.shiftKey);
      gross(sichtbar, Math.max(0, [...listeEl.querySelectorAll('.kachel')].indexOf(el)));
    }
  });
  root.addEventListener('change', async e => {
    if (e.target.dataset.tun !== 'ordner') return;
    let w = e.target.value; if (w === '?') return;
    if (w === '+') { w = await neuerOrdner(); if (!w) return zeichne(); }
    lege([...auswahl], w === '' ? '' : w === '·' ? 'inspire' : 'ordner:' + w);
    OBO.melde(w === '' ? 'Aus Inspire genommen.' : 'In Inspire gelegt.');
  });
  root.addEventListener('keydown', e => {
    const el = e.target.closest && e.target.closest('.kachel'); if (!el) return;
    if (e.key === 'Enter') { e.preventDefault(); el.click(); }
    else if (e.key === ' ') { e.preventDefault(); waehleAus(el.dataset.id, e.shiftKey); }
  });

  /* Ziehen: Kacheln auf einen Ordner oder einen Tag, Dateien aus dem Finder ins Fenster */
  const ART = 'application/x-obo-bilder';
  root.addEventListener('dragstart', e => {
    const el = e.target.closest('.kachel'); if (!el) return;
    const ids = auswahl.has(el.dataset.id) ? [...auswahl] : [el.dataset.id];
    e.dataTransfer.setData(ART, JSON.stringify(ids)); e.dataTransfer.effectAllowed = 'copyMove';
  });
  let zielEl = null;
  const zeigeZiel = el => { if (zielEl !== el) { if (zielEl) zielEl.classList.remove('ziel-an'); zielEl = el; if (el) el.classList.add('ziel-an'); } };
  root.addEventListener('dragover', e => {
    const typen = [...e.dataTransfer.types];
    if (typen.includes(ART)) {
      const el = e.target.closest('[data-ziel]'); zeigeZiel(el);
      if (el) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }
    } else if (typen.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; fallziel.hidden = false; }
  });
  root.addEventListener('dragleave', e => { if (!root.contains(e.relatedTarget)) { fallziel.hidden = true; zeigeZiel(null); } });
  root.addEventListener('dragend', () => zeigeZiel(null));
  root.addEventListener('drop', async e => {
    const el = e.target.closest('[data-ziel]'), daten = e.dataTransfer.getData(ART);
    fallziel.hidden = true; zeigeZiel(null);
    if (daten && el) { e.preventDefault(); lege(JSON.parse(daten), el.dataset.ziel); return OBO.melde(el.dataset.ziel.startsWith('tag:') ? 'Tag vergeben.' : 'In den Ordner gelegt.'); }
    if (e.dataTransfer.files.length) {
      e.preventDefault(); e.stopPropagation();
      const ziel = zielFuerNeue();
      if (el && el.dataset.ziel.startsWith('ordner:')) ziel.ordner = el.dataset.ziel.slice(7);
      if (el && el.dataset.ziel.startsWith('tag:') && !ziel.tags.includes(el.dataset.ziel.slice(4))) ziel.tags.push(el.dataset.ziel.slice(4));
      await nimm(e.dataTransfer.files, ziel); zeichne();
    }
  });
  document.addEventListener('paste', async e => {
    if (OBO.aktiv !== OBO.seiten.bilder || document.querySelector('dialog[open]') || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    const dateien = [...(e.clipboardData ? e.clipboardData.files : [])].filter(istBild); if (!dateien.length) return;
    e.preventDefault(); await nimm(dateien, zielFuerNeue()); zeichne();
  });
  tools.addEventListener('click', async e => {
    const g = e.target.closest('[data-gr]');
    if (g) { groesse = +g.dataset.gr; try { localStorage.setItem('obo-kachel', groesse); } catch (e2) {} return zeichne(); }
    if (e.target.closest('[data-hoch]')) { await waehle(zielFuerNeue()); zeichne(); }
  });
  tools.querySelector('.suche').addEventListener('input', e => { suche = e.target.value.trim(); zeichne(); });
  tools.querySelector('[data-sortierung]').addEventListener('change', e => { sortierung = e.target.value; zeichne(); });

  OBO.seiten.bilder = {
    root, tools,
    zeige(teile) {
      art = ['studio', 'inspire', 'lose'].includes(teile[0]) ? teile[0] : 'alle';
      ordner = art === 'inspire' && teile[1] ? teile[1] : null;
      zeichne();
    },
    neu() { zeichne(); },
  };
})();
