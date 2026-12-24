'use strict';
/* OBO-Studio, Zeitleiste: oben die Zeitachse, darunter die Bausteine nach Kapiteln, sortierbar.
   Quelle ist OBO-Abriss.md. Jede Änderung hier schreibt die Zeile im Abriss um.
   Kurztexte, Stränge, Marken, Seiten und Spannung liegen in studio/daten.json.
   Bilder hängen als Marke ![](bild:kennung) am Ende der Zeile eines Bausteins oder Kapitels. */
(() => {
  const { esc, plain } = OBO;
  // Übliche Spannungskurve im Fünfakter: Lage in Prozent, Spannung 1 bis 10
  const IDEAL = [[0, 2], [8, 2.3], [12, 3.8], [17, 3.3], [20, 3.6], [30, 4.8], [40, 6.2], [44, 5.6], [50, 7.6], [56, 6.4], [60, 6.6], [70, 7.6], [80, 8.6], [84, 7.8], [90, 10], [95, 5], [100, 2]];
  const KAPKOPF = /^\*\*(\d+)\. (.*?)\*\*\s*(.*)$/;
  const SATZENDE = /[.!?…“”"]$/;

  const root = document.createElement('div');
  root.className = 'za';
  root.innerHTML = `    <div class="board"><div class="flaeche"><section class="plan" aria-label="Zeitachse"></section><div class="spaltenhalter"></div></div></div>`;
  const plan = root.querySelector('.plan'), board = root.querySelector('.board'), halter = root.querySelector('.spaltenhalter');
  const tools = document.createElement('div');
  tools.className = 'toolreihe';
  tools.innerHTML = `<span class="zahl"></span>
    <div class="seg" role="group" aria-label="Ansicht"><button data-ansicht="0" aria-pressed="true">Kompakt</button><button data-ansicht="1" aria-pressed="false">Ausführlich</button></div>
    <div class="seg" role="group" aria-label="Bilder"><button data-bm="0" title="Nur Text">Text</button><button data-bm="1" title="Text und Bilder">Text + Bild</button><button data-bm="2" title="Nur Bilder und Titel, wie ein Storyboard">Bild</button></div>
    <button data-nurms aria-pressed="false">Nur Schlüsselszenen</button>
    <div class="seg zoom" role="group" aria-label="Zoom"><button data-zoom="-" aria-label="Verkleinern" title="Verkleinern">−</button><span class="zoomwert" aria-live="polite">100 %</span><button data-zoom="+" aria-label="Vergrößern" title="Vergrößern">+</button></div>
    <div class="seg" role="group" aria-label="Zoomstufe"><button data-zoom="fit" aria-pressed="false" title="Alle Kapitel in die Fensterbreite">Einpassen</button><button data-zoom="100" aria-pressed="true">100 %</button></div>`;

  let m = null, kap = [], sel = null, nurMs = false, gezogen = null, getippt = false;
  let basisAbriss = null, basisDaten = null, S = {};
  let bildmodus = 1;                          // 0 nur Text, 1 Text und Bilder, 2 nur Bilder mit Titel
  try { const b = localStorage.getItem('obo-bildmodus'); if (b !== null) bildmodus = +b || 0; } catch (e) {}

  /* In welchem Akt, in welcher Station liegt Kapitel nr? Die Datei nennt je Akt „von“ und „bis“. */
  const bereich = (liste, nr) => (liste || []).findIndex(a => nr >= a.von && nr <= a.bis);
  const BEREICHE = [['akte', 'akt'], ['stationen', 'station']];

  /* Abriss lesen */
  function karteAus(zeile) {
    const roh = OBO.ohneBilder(zeile).slice(2).trim(), ms = roh.startsWith('◆'), rest = roh.replace(/^◆\s*/, '');
    const t = rest.match(/^\*\*(.+?)\*\*\s*(.*)$/);
    return { titel: t ? t[1].replace(/\.$/, '') : '', text: t ? t[2] : rest, ms: ms && !!t, bilder: OBO.bilderIn(zeile), roh: zeile, nach: [] };
  }
  function lies() {
    const ort = sel && (sel.typ === 'kap' ? { ki: sel.ki } : (() => { const f = finde(sel.id); return f && { ki: f.ki, i: f.i }; })());
    const D = OBO.daten, z = OBO.DOK.abriss.text.split('\n');
    const a = z.findIndex(l => /^## Abriss\s*$/.test(l));
    let e = z.findIndex((l, i) => i > a && /^## /.test(l));
    if (a < 0) { m = { vor: z, kopf: [], nach: [] }; kap = []; }
    else {
      if (e < 0) e = z.length;
      m = { vor: z.slice(0, a + 1), kopf: [], nach: z.slice(e) };
      kap = []; let k = null, frei = [];
      for (let i = a + 1; i < e; i++) {
        const l = z[i], kk = OBO.ohneBilder(l).match(KAPKOPF);
        if (kk) {
          if (k) k.schluss = frei; else m.kopf = frei;
          frei = [];
          k = { nr: +kk[1], titel: kk[2].replace(/\.$/, ''), kurz: kk[3], bilder: OBO.bilderIn(l), roh: l, vor: [], karten: [], schluss: [] };
          kap.push(k);
        } else if (k && l.startsWith('- ')) {
          if (frei.length) { (k.karten.length ? k.karten[k.karten.length - 1].nach : k.vor).push(...frei); frei = []; }
          k.karten.push(karteAus(l));
        } else frei.push(l);
      }
      if (k) k.schluss = frei; else m.kopf = frei;
    }
    const nachText = D.korrekturText || {};
    const anfaenge = Object.keys(nachText);
    let n = 0;
    kap.forEach(k => {
      const info = (D.kapitel || {})[k.nr] || {};
      k.seiten = info.seiten ?? 8; k.spannung = info.spannung ?? 5;
      k.akt = bereich(D.akte, k.nr); k.station = bereich(D.stationen, k.nr);
      k.karten.forEach(c => {
        c.id = 'c' + n++;
        const p = plain(c.text);
        // Szenen: Korrektur unter ihrem Titel. Sonst zählt der Textanfang.
        const eigen = c.titel && D.korrektur[c.titel] ? D.korrektur[c.titel] : nachText[anfaenge.filter(s => p.startsWith(s)).pop()];
        c.faedenEigen = eigen ? [...eigen] : null;
        c.kurzEigen = (c.titel && D.kurz[c.titel]) || '';
        c.marke = c.titel ? ((D.marken.find(x => x.titel === c.titel) || {}).name || '') : '';
      });
    });
    S = Object.fromEntries(D.straenge.map(s => [s.k, s]));
    basisAbriss = OBO.DOK.abriss.text; basisDaten = OBO.DOK.daten.text;
    if (ort && kap[ort.ki]) sel = ort.i === undefined ? { typ: 'kap', ki: ort.ki } : (kap[ort.ki].karten[ort.i] ? { typ: 'bau', id: kap[ort.ki].karten[ort.i].id } : null);
    else sel = null;
    berechne();
  }
  const aktuell = () => OBO.DOK.abriss.text === basisAbriss && OBO.DOK.daten.text === basisDaten;

  function kuerze(t, grenze = 95) {
    const s = t.split(/(?<=[.!?…“])\s+(?=[A-ZÄÖÜ„(])/);
    let aus = s[0];
    for (const x of s.slice(1)) { if (aus.length + 1 + x.length > grenze) break; aus += ' ' + x; }
    return aus;
  }
  /* Abgeleitetes je Baustein: Kurztext, Stränge */
  function berechne() {
    const D = OBO.daten;
    const str = D.straenge.filter(s => s.muster).map(s => ({ k: s.k, re: new RegExp(s.muster) }));
    const gruppe = new RegExp(D.gruppe), pron = new RegExp(D.pronomen);
    kap.forEach(k => {
      let vorher = '';
      k.karten.forEach(c => {
        const p = plain(c.text), ganz = c.titel ? c.titel + '. ' + p : p;
        let f = c.faedenEigen;
        if (!f) {
          const tr = [];
          str.forEach(s => { const x = s.re.exec(ganz); if (x) tr.push([x.index, s.k]); });
          f = tr.sort((x, y) => x[0] - y[0]).map(x => x[1]);
          if (gruppe.test(ganz)) D.vier.forEach(v => { if (!f.includes(v)) f.push(v); });
          if (pron.test(p) && vorher && !f.includes(vorher)) f.unshift(vorher);
          if (!f.length) f = ['welt'];
        }
        if (f.length && f[0] !== 'welt') vorher = f[0];
        c.faeden = f; c.kurz = c.kurzEigen || kuerze(p); c.voll = p !== c.kurz ? p : ''; c.klein = !c.titel;
      });
    });
  }

  /* Abriss schreiben */
  const marken = x => x.bilder.map(id => ' ' + OBO.bildMarke(id)).join('');
  const zeileKarte = c => { const t = c.titel.trim(); return '- ' + ((c.ms && t ? '◆ ' : '') + (t ? `**${t}${SATZENDE.test(t) ? '' : '.'}** ` : '') + c.text.trim()).trim() + marken(c); };
  const zeileKapitel = k => { const t = k.titel.trim(); return (`**${k.nr}. ${t}${SATZENDE.test(t) ? '' : '.'}** ` + k.kurz.trim()).trim() + marken(k); };
  const zeile = x => x.karten ? zeileKapitel(x) : zeileKarte(x);
  /* Beim Tippen wird der Text sofort gemerkt. Stränge, Kurztexte und die Zeitachse oben ziehen in der Tipp-Pause nach,
     damit kein Tastendruck auf sie warten muss. Wer vorher neu zeichnet oder die Kapitel abfragt, holt das Rechnen nach. */
  let ruhe = 0;
  function nachholen() { if (!ruhe) return false; clearTimeout(ruhe); ruhe = 0; berechne(); return true; }
  function nachziehen() { if (nachholen()) { zeichnePlan(); aktualisiere(); } }
  function geaendert(ganz = true) {
    const D = OBO.daten, marke = {};
    D.kurz = {}; D.korrektur = {}; D.korrekturText = {}; D.kapitel = {};
    if (kap.length) BEREICHE.forEach(([liste, feld]) => (D[liste] || []).forEach((a, i) => {
      const nrn = kap.filter(k => k[feld] === i).map(k => k.nr);
      a.von = nrn.length ? Math.min(...nrn) : 0; a.bis = nrn.length ? Math.max(...nrn) : -1;
    }));
    kap.forEach(k => {
      D.kapitel[k.nr] = { seiten: k.seiten, spannung: k.spannung };
      k.karten.forEach(c => {
        const t = c.titel.trim(), anfang = plain(c.text).slice(0, 40);
        if (t && c.kurzEigen) D.kurz[t] = c.kurzEigen;
        if (c.faedenEigen && t) D.korrektur[t] = c.faedenEigen;
        else if (c.faedenEigen && anfang) D.korrekturText[anfang] = c.faedenEigen;
        if (c.marke && c.titel.trim()) marke[c.marke] = c.titel.trim();
      });
    });
    D.marken.forEach(x => { x.titel = marke[x.name] || ''; });
    const text = [...m.vor, ...m.kopf, ...kap.flatMap(k => [k.roh, ...k.vor, ...k.karten.flatMap(c => [c.roh, ...c.nach]), ...k.schluss]), ...m.nach].join('\n');
    OBO.setze('abriss', text); OBO.setzeDaten();
    basisAbriss = OBO.DOK.abriss.text; basisDaten = OBO.DOK.daten.text;
    if (ganz) { clearTimeout(ruhe); ruhe = 0; berechne(); zeichnen(); }
    else { clearTimeout(ruhe); ruhe = setTimeout(nachziehen, 350); }   // beim Tippen bleibt der Editor stehen; gerechnet und gezeichnet wird in der Tipp-Pause
  }

  /* Lage auf der Achse. Die Achse folgt den Kapitelspalten darunter: jedes Kapitel ist oben so breit
     wie seine Spalte, innerhalb des Kapitels zählen die Seiten. Prozente bleiben Anteile am Buch. */
  const SCHMAL = 214, BREIT = 352, NEUKAP = 54, STUFEN = [.5, .67, .8, 1, 1.25, 1.5];
  let zoom = 1, passt = false;                 // passt: „Einpassen“ ist gewählt und folgt der Fensterbreite
  try { const z = localStorage.getItem('obo-zoom'); if (z === 'fit') passt = true; else if (+z > 0) zoom = +z; } catch (e) {}
  const breite = (k, ki) => istBreit(k, ki) ? Math.max(BREIT, SCHMAL * zoom) : SCHMAL * zoom;   // sichtbare Pixel
  const aktFarbe = nr => { const i = OBO.daten.akte.findIndex(a => nr >= a.von && nr <= a.bis); return i < 0 ? '' : `--ak:var(--akt${i % 5 + 1})`; };
  /* Zoom, bei dem alle Kapitel nebeneinander ins Fenster passen */
  function passZoom() {
    const frei = board.clientWidth - parseFloat(getComputedStyle(root).getPropertyValue('--gutter')) - 20;
    return Math.max(.2, Math.floor(frei / (Math.max(1, kap.length) + NEUKAP / SCHMAL)) / SCHMAL);   // samt dem Knopf „Kapitel hinzufügen“
  }
  function setzeZoom(z, einpassen = false) {
    const mitte = (board.scrollLeft + board.clientWidth / 2) / (board.scrollWidth || 1);
    passt = einpassen;
    zoom = einpassen ? passZoom() : Math.round(SCHMAL * Math.min(2, Math.max(.2, z))) / SCHMAL;   // ganze Pixel je Spalte
    try { localStorage.setItem('obo-zoom', einpassen ? 'fit' : String(zoom)); } catch (e) {}
    zeichnen();
    board.scrollLeft = mitte * board.scrollWidth - board.clientWidth / 2;
  }
  function zoomAn() {
    halter.style.zoom = zoom;
    root.style.setProperty('--z', zoom);
    root.classList.toggle('fern', zoom < .62);            // von weitem: nur Titel, dafür lesbar
    root.classList.toggle('bm1', bildmodus === 1); root.classList.toggle('bm2', bildmodus === 2);
    tools.querySelectorAll('[data-bm]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.bm === bildmodus));
    tools.querySelector('.zoomwert').textContent = Math.round(zoom * 100) + ' %';
    tools.querySelector('[data-zoom="fit"]').setAttribute('aria-pressed', passt);
    tools.querySelector('[data-zoom="100"]').setAttribute('aria-pressed', !passt && Math.abs(zoom - 1) < .005);
  }
  const total = () => kap.reduce((s, k) => s + (+k.seiten || 0), 0) || 1;
  const istBreit = (k, ki) => !!sel && (sel.typ === 'kap' ? sel.ki === ki : k.karten.some(c => c.id === sel.id));
  function lagen() {
    const t = total(); let x = 0, px = 0; const aus = {};
    kap.forEach((k, ki) => {
      const w = (+k.seiten || 0) / t * 100;
      k._x = x; k._w = w; k._px = px; k._pw = breite(k, ki);
      k.karten.forEach((c, i) => { const a = (i + .5) / k.karten.length; aus[c.id] = { x: x + a * w, px: px + a * k._pw, ki, i }; });
      x += w; px += k._pw;
    });
    aus.breite = px;
    return aus;
  }
  const finde = id => { for (const k of kap) for (const c of k.karten) if (c.id === id) return { k, c, i: k.karten.indexOf(c), ki: kap.indexOf(k) }; return null; };
  const sichtbar = c => !nurMs || c.ms;

  /* Zeitachse */
  function zeichnePlan() {
    const D = OBO.daten, L = lagen(), B = L.breite || 1;
    const f1 = v => v.toFixed(1);
    let h = '';
    const yS = v => 72 - v * 6.6;
    const pts = kap.map(k => [k._px + k._pw / 2, yS(+k.spannung || 0)]);
    const linie = pts.map((p, i) => (i ? 'L' : 'M') + f1(p[0]) + ' ' + f1(p[1])).join(' ');
    /* Die Akte, wie OBO sie hat (Kapitel von–bis). Linien, Beschriftung und die übliche Kurve richten sich danach:
       Das übliche Auf und Ab eines Akts wird über die Breite des jeweiligen OBO-Akts gelegt. */
    const n = D.akte.length;
    const spann = D.akte.map(a => { const ks = kap.filter(k => k.nr >= a.von && k.nr <= a.bis); return ks.length ? [ks[0]._px, ks[ks.length - 1]._px + ks[ks.length - 1]._pw] : null; });
    const aktPx = p => { const t = Math.min(n - 1e-9, Math.max(0, p / (100 / n))), i = Math.floor(t), sp = spann[i]; return sp ? sp[0] + (t - i) * (sp[1] - sp[0]) : B * p / 100; };
    const ip = IDEAL.map(([x, v]) => [aktPx(x), yS(v)]);
    let ideal = `M${f1(ip[0][0])} ${f1(ip[0][1])}`;
    for (let i = 0; i < ip.length - 1; i++) {
      const a = ip[Math.max(0, i - 1)], b = ip[i], c = ip[i + 1], d = ip[Math.min(ip.length - 1, i + 2)];
      ideal += ` C${f1(b[0] + (c[0] - a[0]) / 6)} ${f1(b[1] + (c[1] - a[1]) / 6)} ${f1(c[0] - (d[0] - b[0]) / 6)} ${f1(c[1] - (d[1] - b[1]) / 6)} ${f1(c[0])} ${f1(c[1])}`;
    }
    const striche = spann.slice(1).map(sp => sp ? `<line x1="${f1(sp[0])}" y1="0" x2="${f1(sp[0])}" y2="76" stroke="#9AA1A8"/>` : '').join('');
    const akte = D.akte.map((a, i) => spann[i] ? `<span class="akt" style="left:${f1(spann[i][0])}px">${i + 1}. Akt · ${esc(a.aufgabe)}</span>` : '').join('');
    const spur = (klasse, inhalt) => `<div class="track ${klasse}" style="width:${B}px">${inhalt}</div>`;
    h += `<div class="row"><div class="lab"><span>Spannung<br>gestrichelt: üblich</span></div>` + spur('t-kurve', `
      <svg width="${B}" height="76" viewBox="0 0 ${B} 76" aria-hidden="true">
        <path d="${ideal} L${B} 76 L0 76 Z" fill="#E1E5E8"/>
        ${striche}
        <path d="${ideal}" fill="none" stroke="#8D949B" stroke-dasharray="5 4"/>
        ${linie ? `<path d="${linie}" fill="none" stroke="#17181C" stroke-width="1.5"/>` : ''}
      </svg>${akte}`) + `</div>`;
    const balken = (liste, text, farbig) => liste.map((a, i) => {
      const ks = kap.filter(k => k.nr >= a.von && k.nr <= a.bis);
      if (!ks.length) return '';
      const w = ks.reduce((s, k) => s + k._w, 0), pw = ks.reduce((s, k) => s + k._pw, 0);
      return `<div class="stat ${farbig ? 'farbe' : ''}" style="left:${ks[0]._px}px;width:${pw}px;${farbig ? aktFarbe(a.von) : ''}" ${text(a, i, w)}</div></div>`;
    }).join('');
    h += `<div class="row"><div class="lab"><span>Fünf Akte<br>in OBO</span></div>` + spur('t-kreis', balken(D.akte, (a, i, w) =>
      `title="${esc((i + 1) + '. Akt, ' + a.aufgabe + ': ' + a.name)}"><div class="si"><b>${i + 1}. Akt · ${esc(a.name)}</b><span>${Math.round(w)} % · üblich ${Math.round(100 / n)} %</span>`, true)) + `</div>`;
    h += `<div class="row"><div class="lab"><span>Story Circle</span></div>` + spur('t-kreis', balken(D.stationen, (s, i, w) =>
      `title="${esc(s.name + ': ' + s.kurz)}"><div class="si"><b>${i + 1} ${esc(s.name)}</b><span>${Math.round(w)} %</span>`)) + `</div>`;
    plan.innerHTML = h;
    root.style.setProperty('--planh', plan.offsetHeight + 'px');     // die Kapitelköpfe haften direkt darunter
  }

  /* Bausteine. Der angeklickte Baustein und der angeklickte Kapitelkopf werden an Ort und Stelle zum Editor. */
  const metaText = (k, t) => `${k.karten.length} ${k.karten.length === 1 ? 'Baustein' : 'Bausteine'} · ${Math.round((+k.seiten || 0) / t * 100)} % · ca. ${+k.seiten || 0} S.`;
  /* Höhe der Textfelder. Beim Tippen nur wachsen lassen, das ist billig. Kleiner wird ein Feld erst in der Tipp-Pause. */
  const passe = ta => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 2 + 'px'; };
  let hochT = 0;
  const hoch = ta => {
    if (ta.scrollHeight > ta.clientHeight) ta.style.height = ta.scrollHeight + 2 + 'px';
    clearTimeout(hochT); hochT = setTimeout(() => { if (ta.isConnected) passe(ta); }, 350);
  };

  /* Bilder im Editor: ansehen, hinzufügen. Ziehen aus dem Finder und Einfügen (Cmd+V) gehen auch. */
  const bildFeld = x => `<div class="feld edbilder"><span>Bilder</span><div class="streifen">` +
    x.bilder.map((id, i) => `<button class="sb" data-bildnr="${i}" aria-label="Bild ansehen">${OBO.bild.html(id)}</button>`).join('') +
    `<button class="plus" data-bildplus>Bild hinzufügen</button></div></div>`;
  function editorKarte(c, f) {
    const D = OBO.daten;
    return `<article class="bau sel ed-offen" tabindex="0" data-id="${c.id}" aria-label="Baustein bearbeiten">
      ${c.titel || c.ms ? `<label class="feld"><span>Titel</span><input type="text" autocomplete="off" data-f="titel" value="${esc(c.titel)}"></label>
      <label class="feld"><span>Was passiert, so kurz wie möglich</span><textarea rows="2" autocomplete="off" data-f="kurzEigen">${esc(c.kurz)}</textarea></label>` : ''}
      <label class="feld"><span>${c.titel ? 'Ausführlich (Text im Abriss)' : 'Text im Abriss'}</span><textarea rows="4" autocomplete="off" data-f="text">${esc(c.text)}</textarea></label>
      ${bildFeld(c)}
      <fieldset><legend>Stränge</legend><div class="wahl">` + D.straenge.map(s =>
        `<label><input type="checkbox" data-strangwahl="${s.k}" ${c.faeden.includes(s.k) ? 'checked' : ''}><i style="background:${s.farbe}"></i>${esc(s.name)}</label>`).join('') + `</div></fieldset>
      <div class="zwei">
        <label class="feld"><span>Gewicht</span><select data-f="gewicht">
          <option value="3" ${c.ms ? 'selected' : ''}>Schlüsselszene</option>
          <option value="2" ${!c.ms && !c.klein ? 'selected' : ''}>Szene</option>
          <option value="1" ${!c.ms && c.klein ? 'selected' : ''}>Detail (ohne Titel)</option></select></label>
        <label class="feld"><span>Marke</span><select data-f="marke" ${c.titel ? '' : 'disabled'}><option value="">keine</option>` +
          D.marken.map(mk => `<option ${c.marke === mk.name ? 'selected' : ''}>${esc(mk.name)}</option>`).join('') + `</select></label>
      </div>
      <label class="feld"><span>Kapitel</span><select data-f="kapitel">` +
        kap.map((k, ki) => `<option value="${ki}" ${ki === f.ki ? 'selected' : ''}>${k.nr}. ${esc(k.titel)}</option>`).join('') + `</select></label>
      <div class="knoepfe"><button class="haupt" data-zu>Fertig</button><button data-danach>Neuer Baustein danach</button><button data-doppelt>Duplizieren</button><button class="gefahr" data-weg>Löschen</button></div>
      <p class="quer"><a href="#/drehbuch/${f.k.nr}">Kapitel ${f.k.nr} im Drehbuch lesen</a></p>
    </article>`;
  }
  function editorKapitel(k, ki, t) {
    return `<div class="kap-kopf sel ed-offen" data-kap="${ki}" tabindex="0" aria-label="Kapitel ${k.nr} bearbeiten">
      <label class="feld"><span>Kapitel ${k.nr}, Titel</span><input type="text" autocomplete="off" data-f="titel" value="${esc(k.titel)}"></label>
      <label class="feld"><span>Was passiert, so kurz wie möglich</span><textarea rows="3" autocomplete="off" data-f="kurz">${esc(k.kurz)}</textarea></label>
      <div class="zwei">
        <label class="feld"><span>Geschätzte Seiten</span><input type="number" min="0" max="80" data-f="seiten" value="${+k.seiten || 0}"></label>
        <label class="feld"><span>Spannung 1 bis 10</span><input type="number" min="1" max="10" data-f="spannung" value="${+k.spannung || 1}"></label>
      </div>
      <div class="zwei">` + BEREICHE.map(([liste, feld]) => `
        <label class="feld"><span>${feld === 'akt' ? 'Akt' : 'Story Circle'}</span><select data-f="${feld}">${k[feld] < 0 ? '<option value="-1" selected>keiner</option>' : ''}` +
          (OBO.daten[liste] || []).map((a, i) => `<option value="${i}" ${k[feld] === i ? 'selected' : ''}>${i + 1}${feld === 'akt' ? '.' : ''} ${esc(a.name)}</option>`).join('') + `</select></label>`).join('') + `
      </div>
      ${bildFeld(k)}
      <div class="meta" data-meta="${ki}">${metaText(k, t)}</div>
      <div class="knoepfe"><button class="haupt" data-zu>Fertig</button><button data-kap-schub="-1" ${ki ? '' : 'disabled'} title="Kapitel eine Stelle nach vorn">← Früher</button><button data-kap-schub="1" ${ki < kap.length - 1 ? '' : 'disabled'} title="Kapitel eine Stelle nach hinten">Später →</button><button data-kap-danach>Neues Kapitel danach</button><button class="gefahr" data-kap-weg>Kapitel löschen</button></div>
      <p class="quer"><a href="#/drehbuch/${k.nr}">Kapitel ${k.nr} im Drehbuch lesen</a></p>
    </div>`;
  }
  function zeichneBoard() {
    const t = total();
    halter.innerHTML = '<div class="spalten">' + kap.map((k, ki) => {
      const kopfOffen = sel && sel.typ === 'kap' && sel.ki === ki;
      return `<section class="kap" data-spalte="${ki}" style="width:${breite(k, ki) / zoom}px;${aktFarbe(k.nr)}">
        ${kopfOffen ? editorKapitel(k, ki, t) : `<div class="kap-kopf" data-kap="${ki}" draggable="true" tabindex="0" role="button" aria-label="Kapitel ${k.nr} bearbeiten">
          <h2><span>${k.nr}</span>${esc(k.titel)}</h2>
          <div class="meta" data-meta="${ki}">${metaText(k, t)}</div>
          <p>${esc(plain(k.kurz))}</p>
        </div>`}
        ${bildmodus && k.bilder.length && !kopfOffen ? `<div class="bb kapbild" data-bild-kap="${ki}">${OBO.bild.html(k.bilder[0])}${k.bilder.length > 1 ? `<span class="mehr">+${k.bilder.length - 1}</span>` : ''}</div>` : ''}
        <div class="liste" data-liste="${ki}">` + k.karten.map((c, i) => sel && sel.id === c.id ? editorKarte(c, { k, ki, i }) : `
          <article class="bau ${c.ms ? 'ms' : c.klein ? 'klein' : ''} ${sichtbar(c) ? '' : 'dim'} ${c.bilder.length ? 'hatbild' : ''}" draggable="true" tabindex="0" data-id="${c.id}">
            ${bildmodus && c.bilder.length ? `<div class="bb" data-bild-von="${c.id}">${OBO.bild.html(c.bilder[0])}${c.bilder.length > 1 ? `<span class="mehr">+${c.bilder.length - 1}</span>` : ''}</div>` : ''}
            ${c.titel ? `<h3>${esc(c.titel)}</h3>` : ''}
            ${c.kurz ? `<p class="${c.voll ? 'ers' : ''}">${esc(c.kurz)}</p>` : ''}
            ${c.voll ? `<p class="voll">${esc(c.voll)}</p>` : ''}
            <div class="faeden">${c.faeden.map(f => S[f] ? `<i style="background:${S[f].farbe}" title="${esc(S[f].name)}"></i>` : '').join('')}${!bildmodus && c.bilder.length ? `<span class="bz" title="${c.bilder.length === 1 ? 'Ein Bild' : c.bilder.length + ' Bilder'}">${c.bilder.length}</span>` : ''}${c.marke ? `<span class="rolle">${esc(c.marke)}</span>` : ''}</div>
          </article>`).join('') + `</div>
        <button class="neu" data-neu="${ki}">Baustein hinzufügen</button>
      </section>`;
    }).join('') + '<button class="neukap" data-kap-neu aria-label="Kapitel hinzufügen" title="Kapitel hinzufügen"><b>+</b><span>Kapitel</span></button></div>';
    board.querySelectorAll('.ed-offen').forEach(el => { el.style.zoom = 1 / zoom; });   // der Editor bleibt in Lesegröße
    board.querySelectorAll('.ed-offen textarea').forEach(passe);
    aktualisiere();
  }
  /* Zahlen nachziehen, ohne die Bausteine neu zu zeichnen */
  function aktualisiere() {
    const t = total();
    board.querySelectorAll('[data-meta]').forEach(el => { el.textContent = metaText(kap[+el.dataset.meta], t); });
    const ms = kap.reduce((s, k) => s + k.karten.filter(c => c.ms).length, 0);
    tools.querySelector('.zahl').textContent = `${kap.reduce((s, k) => s + k.karten.length, 0)} Bausteine, ${ms} Schlüsselszenen`;
  }

  function zeichnen() { nachholen(); zoomAn(); zeichnePlan(); zeichneBoard(); }
  const element = s => s && (s.typ === 'bau' ? board.querySelector(`.bau[data-id="${s.id}"]`) : board.querySelector(`.kap-kopf[data-kap="${s.ki}"]`));

  /* Editor öffnen (oder mit null schließen) */
  function waehle(s) {
    sel = s; getippt = false; zeichnen();
    const el = element(s);
    if (el) { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); el.focus({ preventScroll: true }); }
  }
  /* Nur hinzeigen: Sprung aus dem Überblick oder aus dem Drehbuch */
  function zeige(s) {
    const el = element(s); if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: s.typ === 'bau' ? 'center' : 'nearest', inline: 'center' });
    el.classList.remove('blitz'); void el.offsetWidth; el.classList.add('blitz');
  }
  /* Bilder: an einen Baustein oder ein Kapitel hängen, wieder abnehmen, nach vorn holen */
  const zielObjekt = s => s && (s.typ === 'kap' ? kap[s.ki] : (finde(s.id) || {}).c);
  /* Nach dem Hochladen kann die Datei neu gelesen worden sein: dasselbe Stück wiederfinden */
  function frisch(x) {
    if (x.karten) return kap.includes(x) ? x : kap.find(k => k.nr === x.nr);
    const alle = kap.flatMap(k => k.karten);
    return alle.includes(x) ? x : alle.find(c => c.titel ? c.titel === x.titel : c.text === x.text);
  }
  function haenge(x, ids) {
    if (!ids.length) return;
    x = frisch(x);
    if (!x) return OBO.melde('Die Stelle gibt es nicht mehr. Die Bilder liegen in der Bibliothek unter „Ohne Platz“.', 6000);
    ids = ids.filter(id => !x.bilder.includes(id)); if (!ids.length) return;
    OBO.merken(); x.bilder.push(...ids); x.roh = zeile(x); geaendert();
  }
  const ktx = x => ({
    entferne(id) { const y = frisch(x); if (!y) return; OBO.merken(); y.bilder = y.bilder.filter(b => b !== id); y.roh = zeile(y); geaendert(); },
    zuerst(id) { const y = frisch(x); if (!y) return; OBO.merken(); y.bilder = [id, ...y.bilder.filter(b => b !== id)]; y.roh = zeile(y); geaendert(); },
  });
  function neuerBaustein(ki, i, bilder = []) {
    OBO.merken();
    const c = { id: 'n' + Date.now().toString(36), titel: 'Neuer Baustein', text: '', ms: false, nach: [], kurzEigen: '', faedenEigen: ['welt'], marke: '', bilder };
    c.roh = zeileKarte(c);
    kap[ki].karten.splice(i, 0, c); sel = { typ: 'bau', id: c.id }; geaendert(); waehle(sel);
    const t = board.querySelector('.ed-offen [data-f="titel"]'); if (t) { t.focus(); t.select(); }
  }
  function verschiebe(id, ki, i) {
    const f = finde(id); if (!f) return;
    OBO.merken(); f.k.karten.splice(f.i, 1);
    if (f.k === kap[ki] && f.i < i) i--;
    kap[ki].karten.splice(Math.max(0, Math.min(i, kap[ki].karten.length)), 0, f.c);
    geaendert();
  }
  /* Kapitel anlegen, verschieben, löschen. Die Nummern werden neu gezählt, Akte und Stationen ziehen mit,
     und im Drehbuch wandert der Text des Kapitels unter seiner neuen Nummer mit. */
  const DKOPF = /^## (\d+)\. (.*)$/;
  const gross = t => t.trim().replace(/\.$/, '').toLocaleUpperCase('de');
  function drehbuchTeile() {
    const vor = [], teile = []; let t = null;
    OBO.DOK.drehbuch.text.split('\n').forEach(l => {
      const x = l.match(DKOPF);
      if (x) teile.push(t = { nr: +x[1], titel: x[2], zeilen: [l] }); else (t ? t.zeilen : vor).push(l);
    });
    return { vor, teile };
  }
  /* Was nach dem letzten Kapitel hinter einer Trennlinie steht, gehört nicht zum Kapitel und bleibt am Ende. */
  function loeseEnde() {
    const l = kap[kap.length - 1]; if (!l) return;
    const i = l.schluss.findIndex(x => x.trim() === '---');
    if (i >= 0) { m.nach = [...l.schluss.slice(i), ...m.nach]; l.schluss = l.schluss.slice(0, i); }
  }
  function zaehleNeu(weg = []) {
    const folge = kap.map((k, i) => ({ alt: k.frisch ? null : k.nr, nr: i + 1, titel: k.titel, neu: !!k.frisch }));
    kap.forEach((k, i) => {
      k.nr = i + 1; delete k.frisch; k.roh = zeileKapitel(k);
      if (!k.schluss.length || k.schluss[k.schluss.length - 1].trim()) k.schluss.push('');
    });
    const { vor, teile } = drehbuchTeile(), benutzt = new Set(), aus = [...vor];
    const sauber = z => { z = [...z]; while (z.length > 1 && !z[z.length - 1].trim()) z.pop(); return [...z, '']; };
    folge.forEach(f => {
      const t = f.alt !== null && teile.find(x => x.nr === f.alt && !benutzt.has(x));
      if (t) { benutzt.add(t); aus.push(`## ${f.nr}. ${t.titel}`, ...sauber(t.zeilen).slice(1)); }
      else if (f.neu) aus.push(`## ${f.nr}. ${gross(f.titel)}`, '');
    });
    teile.filter(t => !benutzt.has(t) && !weg.includes(t.nr)).forEach(t => aus.push(...sauber(t.zeilen)));   // Drehbuch-Kapitel ohne Gegenstück bleiben stehen
    OBO.setze('drehbuch', aus.join('\n'));
  }
  function neuesKapitel(ki) {                   // hinter Kapitel ki
    OBO.merken(); loeseEnde();
    if (!/^## Abriss\s*$/.test(m.vor[m.vor.length - 1] || '')) m.vor.push('', '## Abriss');
    if (!kap.length && !m.kopf.length) m.kopf = [''];
    const nb = kap[ki] || kap[ki + 1] || {};
    const k = { nr: 0, frisch: true, titel: 'Neues Kapitel', kurz: '', bilder: [], vor: [], karten: [], schluss: [''],
      seiten: 8, spannung: nb.spannung ?? 5, akt: nb.akt ?? 0, station: nb.station ?? 0 };
    kap.splice(ki + 1, 0, k); zaehleNeu();
    sel = { typ: 'kap', ki: ki + 1 }; geaendert(); waehle(sel);
    const t = board.querySelector('.ed-offen [data-f="titel"]'); if (t) { t.focus(); t.select(); }
  }
  function verschiebeKapitel(ki, nach) {
    nach = Math.max(0, Math.min(kap.length - 1, nach));
    if (nach === ki || !kap[ki]) return false;
    OBO.merken(); loeseEnde();
    const offen = sel && sel.typ === 'kap' ? kap[sel.ki] : null;
    const k = kap.splice(ki, 1)[0]; kap.splice(nach, 0, k);
    const l = kap[nach - 1], r = kap[nach + 1];
    // Das Kapitel bleibt in seinem Akt, solange ein Nachbar dazugehört. Sonst gehört es zum Akt davor.
    ['akt', 'station'].forEach(f => { if (!((l && l[f] === k[f]) || (r && r[f] === k[f]))) k[f] = (l || r || k)[f]; });
    zaehleNeu();
    if (offen) sel = { typ: 'kap', ki: kap.indexOf(offen) };
    geaendert();
    return true;
  }
  async function loescheKapitel(ki) {
    const k = kap[ki], t = drehbuchTeile().teile.find(x => x.nr === k.nr);
    const w = t ? OBO.ohneBilder(t.zeilen.slice(1).join(' ')).split(/\s+/).filter(x => /[A-Za-zÄÖÜäöüß0-9]/.test(x)).length : 0;
    const mit = [];
    if (k.karten.length) mit.push(k.karten.length === 1 ? 'ein Baustein' : k.karten.length + ' Bausteine');
    if (w) mit.push(`der Text im Drehbuch (${w.toLocaleString('de')} ${w === 1 ? 'Wort' : 'Wörter'})`);
    const ok = await OBO.frage({
      titel: `Kapitel ${k.nr} „${k.titel}“ löschen?`,
      text: (mit.length ? 'Gelöscht werden auch: ' + mit.join(' und ') + '. ' : '') + (ki < kap.length - 1 ? 'Die folgenden Kapitel rücken auf. ' : '') + '„Rückgängig“ holt alles zurück.',
      ja: 'Kapitel löschen', gefahr: true });
    if (!ok) return;
    ki = kap.indexOf(k);
    if (ki < 0) return OBO.melde('Die Datei wurde inzwischen neu geladen. Bitte noch einmal löschen.', 5000);
    OBO.merken(); loeseEnde();
    kap.splice(ki, 1); zaehleNeu([k.nr]);
    sel = null; geaendert();
    OBO.melde('Kapitel gelöscht. „Rückgängig“ holt es zurück.');
  }
  /* Neuer Titel in der Zeitleiste: die Überschrift im Drehbuch folgt, solange sie bisher gleich hieß. */
  function benenneDrehbuch(nr, alt, neu) {
    const z = OBO.DOK.drehbuch.text.split('\n');
    const i = z.findIndex(l => { const x = l.match(DKOPF); return x && +x[1] === nr; });
    if (i < 0 || z[i].match(DKOPF)[2].trim() !== gross(alt)) return;
    z[i] = `## ${nr}. ${gross(neu)}`; OBO.setze('drehbuch', z.join('\n'));
  }

  function gewicht(c, wert) {
    if (wert === '1') {                       // Detail: der Titel geht im Text auf
      if (c.titel.trim()) c.text = (c.titel.trim() + (SATZENDE.test(c.titel.trim()) ? ' ' : '. ') + c.text).trim();
      c.titel = ''; c.ms = false; c.kurzEigen = ''; c.marke = '';
      return;
    }
    if (!c.titel.trim()) {                    // aus einem Detail wird eine Szene: erster kurzer Satz wird Titel
      const x = c.text.match(/^(.{2,40}?[.!?…])\s+(.*)$/);
      if (x) { c.titel = x[1].replace(/\.$/, ''); c.text = x[2]; } else c.titel = 'Ohne Titel';
    }
    c.ms = wert === '3';
  }

  /* Ereignisse */
  root.addEventListener('click', e => {
    const z = s => e.target.closest(s);
    let el;
    if (z('a')) return;
    if (z('[data-zu]')) { const alt = sel; waehle(null); const a = element(alt); if (a) a.focus({ preventScroll: true }); return; }
    if ((el = z('[data-neu]'))) return neuerBaustein(+el.dataset.neu, kap[+el.dataset.neu].karten.length);
    if (z('[data-danach]')) { const f = finde(sel.id); return neuerBaustein(f.ki, f.i + 1); }
    if (z('[data-weg]')) { const f = finde(sel.id); OBO.merken(); f.k.karten.splice(f.i, 1); if (f.c.nach.length) (f.i ? f.k.karten[f.i - 1].nach : f.k.vor).push(...f.c.nach); sel = null; geaendert(); return OBO.melde('Gelöscht. „Rückgängig“ holt den Baustein zurück.'); }
    if (z('[data-doppelt]')) {
      const f = finde(sel.id); OBO.merken();
      const c = Object.assign({}, f.c, { id: 'n' + Date.now().toString(36), titel: f.c.titel ? f.c.titel + ' (Kopie)' : '', nach: [], bilder: [...f.c.bilder], faedenEigen: [...f.c.faeden], marke: '' });
      c.roh = zeileKarte(c); f.k.karten.splice(f.i + 1, 0, c); sel = { typ: 'bau', id: c.id }; geaendert(); return waehle(sel);
    }
    if (z('[data-kap-neu]')) return neuesKapitel(kap.length - 1);
    if (z('[data-kap-danach]')) return neuesKapitel(sel.ki);
    if ((el = z('[data-kap-schub]'))) {
      if (verschiebeKapitel(sel.ki, sel.ki + +el.dataset.kapSchub)) { waehle(sel); const k2 = board.querySelector(`.ed-offen [data-kap-schub="${el.dataset.kapSchub}"]:not(:disabled)`) || board.querySelector('.ed-offen [data-kap-schub]:not(:disabled)'); if (k2) k2.focus({ preventScroll: true }); }
      return;
    }
    if (z('[data-kap-weg]')) return void loescheKapitel(sel.ki);
    if (z('[data-bildplus]')) { const x = zielObjekt(sel); return void OBO.bild.hinzu().then(ids => haenge(x, ids)); }
    if ((el = z('[data-bildnr]'))) { const x = zielObjekt(sel); return OBO.bild.gross(x.bilder, +el.dataset.bildnr, ktx(x)); }
    if ((el = z('[data-bild-von]'))) { const c = finde(el.dataset.bildVon).c; return OBO.bild.gross(c.bilder, 0, ktx(c)); }
    if ((el = z('[data-bild-kap]'))) { const k = kap[+el.dataset.bildKap]; return OBO.bild.gross(k.bilder, 0, ktx(k)); }
    if (z('.ed-offen')) return;                                   // im Editor: nichts neu zeichnen
    if ((el = z('.bau'))) return waehle({ typ: 'bau', id: el.dataset.id });
    if ((el = z('.kap-kopf'))) return waehle({ typ: 'kap', ki: +el.dataset.kap });
    if (sel && z('.board')) waehle(null);                         // Klick ins Leere schließt den Editor
  });
  board.addEventListener('input', e => {
    const t = e.target;
    if (!sel || !t.closest('.ed-offen')) return;
    if (!getippt) { OBO.merken(); getippt = true; }
    let ganz = false;
    if (sel.typ === 'kap') {
      const k = kap[sel.ki], f = t.dataset.f;
      if (f === 'seiten' || f === 'spannung') k[f] = Math.max(0, +t.value || 0);
      else if (f === 'akt' || f === 'station') {                  // Grenze verschieben: Akte bleiben am Stück und in ihrer Reihenfolge
        const v = +t.value; k[f] = v;
        if (v >= 0) kap.forEach((x, xi) => { if (x[f] >= 0 && ((xi < sel.ki && x[f] > v) || (xi > sel.ki && x[f] < v))) x[f] = v; });
        ganz = true;
      }
      else { const alt = k[f]; k[f] = t.value.replace(/\n/g, ' '); k.roh = zeileKapitel(k); if (f === 'titel') benenneDrehbuch(k.nr, alt, k[f]); }
    } else {
      const f = finde(sel.id); if (!f) return;
      const c = f.c;
      if (t.dataset.strangwahl) {
        const k = t.dataset.strangwahl;
        c.faedenEigen = OBO.daten.straenge.map(s => s.k).filter(s => s === k ? t.checked : c.faeden.includes(s));
      } else if (t.dataset.f === 'gewicht') { gewicht(c, t.value); ganz = true; }
      else if (t.dataset.f === 'marke') { if (t.value) kap.forEach(k => k.karten.forEach(x => { if (x.marke === t.value) x.marke = ''; })); c.marke = t.value; ganz = true; }
      else if (t.dataset.f === 'kapitel') { f.k.karten.splice(f.i, 1); kap[+t.value].karten.push(c); ganz = true; }
      else c[t.dataset.f] = t.value.replace(/\n/g, ' ');
      c.roh = zeileKarte(c);
    }
    geaendert(ganz);
    if (ganz) {                                                   // neu gezeichnet: Feld wiederfinden
      const neu = t.dataset.f && board.querySelector(`.ed-offen [data-f="${t.dataset.f}"]`);
      const el = element(sel); if (el) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (neu) neu.focus({ preventScroll: true });
    } else if (t.tagName === 'TEXTAREA') hoch(t);
  });
  board.addEventListener('focusout', e => { if (e.target.closest('.ed-offen')) getippt = false; });

  root.addEventListener('keydown', e => {
    const offen = e.target.closest && e.target.closest('.ed-offen');
    if (offen && e.key === 'Escape') { e.preventDefault(); const alt = sel; waehle(null); const a = element(alt); if (a) a.focus({ preventScroll: true }); return; }
    if (offen && e.target !== offen) return;                      // in einem Feld des Editors
    const b = e.target.closest && e.target.closest('.bau, .kap-kopf');
    if (!b) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!offen) b.click(); return; }
    if (!e.altKey) return;
    if (b.classList.contains('kap-kopf')) {                       // Alt + Pfeil links/rechts schiebt das Kapitel
      if (offen || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      e.preventDefault();
      const von = +b.dataset.kap, nach = von + (e.key === 'ArrowLeft' ? -1 : 1);
      if (verschiebeKapitel(von, nach)) { const neu = board.querySelector(`.kap-kopf[data-kap="${nach}"]`); if (neu) { neu.focus(); neu.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } }
      return;
    }
    if (!b.classList.contains('bau')) return;
    const f = finde(b.dataset.id); let ki = f.ki, i = f.i;
    if (e.key === 'ArrowUp') i--; else if (e.key === 'ArrowDown') i += 2;
    else if (e.key === 'ArrowLeft') { ki--; i = Math.min(i, (kap[ki] || { karten: [] }).karten.length); }
    else if (e.key === 'ArrowRight') { ki++; i = Math.min(i, (kap[ki] || { karten: [] }).karten.length); }
    else return;
    e.preventDefault();
    if (ki < 0 || ki >= kap.length || i < 0) return;
    verschiebe(f.c.id, ki, i);
    const neu = board.querySelector(`.bau[data-id="${f.c.id}"]`); if (neu) { neu.focus(); neu.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  });

  /* Ziehen */
  const ziel = document.createElement('div'); ziel.className = 'ziel';
  let gezogenKap = null, kapZiel = null;      // Kapitel am Kopf ziehen
  const zeigeKapZiel = (el, seite) => {
    if (kapZiel && (kapZiel.el !== el || kapZiel.seite !== seite)) kapZiel.el.classList.remove('kz-l', 'kz-r');
    kapZiel = el ? { el, seite } : null;
    if (el) el.classList.add(seite < 0 ? 'kz-l' : 'kz-r');
  };
  board.addEventListener('dragstart', e => {
    const kopf = e.target.closest('.kap-kopf');
    if (kopf && !e.target.closest('.bau')) {
      if (kopf.classList.contains('ed-offen')) return void e.preventDefault();
      gezogenKap = +kopf.dataset.kap; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'Kapitel ' + kap[gezogenKap].nr);
      const sp = kopf.closest('.kap'); setTimeout(() => sp.classList.add('zieht'), 0);
      return;
    }
    const b = e.target.closest('.bau'); if (!b || b.classList.contains('ed-offen')) return;
    gezogen = b.dataset.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', gezogen);
    setTimeout(() => b.classList.add('zieht'), 0);
  });
  /* Bilddateien aus dem Finder: auf einen Baustein oder Kapitelkopf hängt sie an, in eine Spalte legt einen neuen Baustein an */
  let fallEl = null;
  const zeigeFall = el => { if (fallEl !== el) { if (fallEl) fallEl.classList.remove('faellt'); fallEl = el; if (el) el.classList.add('faellt'); } };
  board.addEventListener('dragleave', e => { if (!board.contains(e.relatedTarget)) zeigeFall(null); });
  board.addEventListener('dragover', e => {
    if (OBO.bild.mitDateien(e)) {
      const el = e.target.closest('.bau, .kap-kopf, .kap'); zeigeFall(el);
      if (el) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }
      return;
    }
    if (gezogenKap !== null) {
      const sp = e.target.closest('.kap'); if (!sp) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'move';
      const r = sp.getBoundingClientRect();
      return zeigeKapZiel(sp, e.clientX < r.left + r.width / 2 ? -1 : 1);
    }
    if (!gezogen) return;
    const kapEl = e.target.closest('.kap'); if (!kapEl) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    const liste = kapEl.querySelector('.liste');
    const nach = [...liste.querySelectorAll('.bau:not(.zieht)')].find(b => { const r = b.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
    liste.insertBefore(ziel, nach || null);
  });
  board.addEventListener('drop', async e => {
    if (OBO.bild.mitDateien(e)) {
      const el = e.target.closest('.bau, .kap-kopf, .kap'), dateien = [...e.dataTransfer.files];
      zeigeFall(null);
      if (!el || !dateien.length) return;
      e.preventDefault(); e.stopPropagation();
      const x = el.classList.contains('bau') ? finde(el.dataset.id).c : el.classList.contains('kap-kopf') ? kap[+el.dataset.kap] : null;
      const spalte = x ? null : kap[+el.querySelector('.liste').dataset.liste];
      const ids = await OBO.bild.nimm(dateien); if (!ids.length) return;
      if (x) return haenge(x, ids);
      const k = frisch(spalte); if (k) neuerBaustein(kap.indexOf(k), k.karten.length, ids);
      return;
    }
    if (gezogenKap !== null) {
      e.preventDefault();
      const von = gezogenKap, z = kapZiel; gezogenKap = null; zeigeKapZiel(null);
      if (!z) return;
      const stelle = +z.el.dataset.spalte + (z.seite > 0 ? 1 : 0), nach = stelle > von ? stelle - 1 : stelle;
      if (verschiebeKapitel(von, nach)) { const neu = board.querySelector(`.kap-kopf[data-kap="${nach}"]`); if (neu) neu.classList.add('blitz'); }
      else zeichnen();
      return;
    }
    if (!gezogen || !ziel.parentNode) return;
    e.preventDefault();
    const liste = ziel.parentNode, ki = +liste.dataset.liste;
    const davor = [...liste.children].slice(0, [...liste.children].indexOf(ziel)).filter(n => n.classList.contains('bau') && n.dataset.id !== gezogen).length;
    const id = gezogen; gezogen = null; ziel.remove();
    const f = finde(id); OBO.merken(); f.k.karten.splice(f.i, 1); kap[ki].karten.splice(davor, 0, f.c);
    geaendert();
    const neu = board.querySelector(`.bau[data-id="${id}"]`); if (neu) neu.classList.add('blitz');
  });
  board.addEventListener('dragend', () => { gezogen = null; gezogenKap = null; zeigeKapZiel(null); ziel.remove(); board.querySelectorAll('.zieht').forEach(n => n.classList.remove('zieht')); });

  root.addEventListener('paste', async e => {
    const dateien = [...(e.clipboardData ? e.clipboardData.files : [])].filter(OBO.bild.istBild);
    if (!sel || !dateien.length) return;
    e.preventDefault();
    const x = zielObjekt(sel); haenge(x, await OBO.bild.nimm(dateien));
  });

  /* Werkzeuge */
  tools.addEventListener('click', e => {
    const a = e.target.closest('[data-ansicht]'), zk = e.target.closest('[data-zoom]'), bm = e.target.closest('[data-bm]');
    if (bm) { bildmodus = +bm.dataset.bm; try { localStorage.setItem('obo-bildmodus', bildmodus); } catch (e2) {} return zeichnen(); }
    if (zk) {
      const w = zk.dataset.zoom;
      if (w === 'fit') return setzeZoom(0, true);
      if (w === '100') return setzeZoom(1);
      const stufen = [...new Set([passZoom(), ...STUFEN])].sort((x, y) => x - y);
      const ziel = w === '+' ? stufen.find(s => s > zoom + .005) : stufen.filter(s => s < zoom - .005).pop();
      if (ziel) setzeZoom(ziel);
    } else if (a) {
      const voll = a.dataset.ansicht === '1'; root.classList.toggle('voll', voll);
      tools.querySelectorAll('[data-ansicht]').forEach(b => b.setAttribute('aria-pressed', (b.dataset.ansicht === '1') === voll));
    } else if (e.target.closest('[data-nurms]')) { nurMs = !nurMs; e.target.closest('[data-nurms]').setAttribute('aria-pressed', nurMs); zeichnen(); }
  });

  addEventListener('resize', () => {
    if (!plan.isConnected) return;
    if (passt) setzeZoom(0, true); else root.style.setProperty('--planh', plan.offsetHeight + 'px');
  });

  OBO.seiten.zeitleiste = {
    root, tools,
    zeige(teile) {
      if (!aktuell()) lies();
      if (passt && board.clientWidth) zoom = passZoom();
      zeichnen();
      if (passt && !board.clientWidth) requestAnimationFrame(() => setzeZoom(0, true));   // noch nicht im Fenster
      if (teile[0] === 'kap' && kap.some(k => k.nr === +teile[1])) zeige({ typ: 'kap', ki: kap.findIndex(k => k.nr === +teile[1]) });
    },
    neu() { lies(); zeichnen(); },
    /* Für das Drehbuch: die Kapitel des Abrisses mit ihren Bausteinen */
    kapitel() { if (!aktuell()) lies(); nachholen(); return kap; },
  };
})();
