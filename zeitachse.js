'use strict';
/* OBO-Studio, Zeitleiste: oben die Zeitachse, darunter je Kapitel ein Block mit seiner Überschrift.
   Ein Klick auf den Block öffnet das Kapitel im Drehbuch, dort steht der Text.
   Titel und Reihenfolge kommen aus den Kapitelköpfen in OBO-Abriss.md, Seiten, Spannung, Akte und Stationen aus studio/daten.json.
   Was im Abriss unter einem Kapitelkopf steht, zeigt die Zeitleiste nicht, reicht es aber unverändert durch. */
(() => {
  const { esc } = OBO;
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
  tools.innerHTML = `<div class="seg zoom" role="group" aria-label="Zoom"><button data-zoom="-" aria-label="Verkleinern" title="Verkleinern">−</button><span class="zoomwert" aria-live="polite">100 %</span><button data-zoom="+" aria-label="Vergrößern" title="Vergrößern">+</button></div>
    <div class="seg" role="group" aria-label="Zoomstufe"><button data-zoom="fit" aria-pressed="false" title="Alle Kapitel in die Fensterbreite">Einpassen</button><button data-zoom="100" aria-pressed="true">100 %</button></div>`;

  let m = null, kap = [], sel = null, getippt = false;       // sel: Kapitel, dessen Angaben gerade offen sind
  let basisAbriss = null, basisDaten = null;

  /* In welchem Akt, in welcher Station liegt Kapitel nr? Die Datei nennt je Akt „von“ und „bis“. */
  const bereich = (liste, nr) => (liste || []).findIndex(a => nr >= a.von && nr <= a.bis);
  const BEREICHE = [['akte', 'akt'], ['stationen', 'station']];

  /* Abriss lesen: je Kapitel der Kopf (roh) und alle Zeilen darunter (zeilen) */
  function lies() {
    const D = OBO.daten, z = OBO.DOK.abriss.text.split('\n');
    const a = z.findIndex(l => /^## Abriss\s*$/.test(l));
    let e = z.findIndex((l, i) => i > a && /^## /.test(l));
    kap = [];
    if (a < 0) m = { vor: z, kopf: [], nach: [] };
    else {
      if (e < 0) e = z.length;
      m = { vor: z.slice(0, a + 1), kopf: [], nach: z.slice(e) };
      for (let i = a + 1; i < e; i++) {
        const kk = OBO.ohneBilder(z[i]).match(KAPKOPF);
        if (kk) kap.push({ nr: +kk[1], titel: kk[2].replace(/\.$/, ''), roh: z[i], zeilen: [] });
        else (kap.length ? kap[kap.length - 1].zeilen : m.kopf).push(z[i]);
      }
    }
    kap.forEach(k => {
      const info = (D.kapitel || {})[k.nr] || {};
      k.seiten = info.seiten ?? 8; k.spannung = info.spannung ?? 5;
      k.akt = bereich(D.akte, k.nr); k.station = bereich(D.stationen, k.nr);
    });
    basisAbriss = OBO.DOK.abriss.text; basisDaten = OBO.DOK.daten.text;
    if (sel && !kap[sel.ki]) sel = null;
  }
  const aktuell = () => OBO.DOK.abriss.text === basisAbriss && OBO.DOK.daten.text === basisDaten;

  /* Abriss schreiben. Vom Kapitelkopf ändern sich nur Nummer und Titel, der Rest der Zeile bleibt. */
  const kopfZeile = k => { const t = k.titel.trim(); return k.roh.replace(/^\*\*\d+\. .*?\*\*/, () => `**${k.nr}. ${t}${SATZENDE.test(t) ? '' : '.'}**`); };
  let ruhe = 0;                                 // beim Tippen zieht die Zeitachse oben erst in der Tipp-Pause nach
  function geaendert(ganz = true) {
    const D = OBO.daten;
    D.kapitel = Object.fromEntries(kap.map(k => [k.nr, { seiten: k.seiten, spannung: k.spannung }]));
    if (kap.length) BEREICHE.forEach(([liste, feld]) => (D[liste] || []).forEach((a, i) => {
      const nrn = kap.filter(k => k[feld] === i).map(k => k.nr);
      a.von = nrn.length ? Math.min(...nrn) : 0; a.bis = nrn.length ? Math.max(...nrn) : -1;
    }));
    OBO.setze('abriss', [...m.vor, ...m.kopf, ...kap.flatMap(k => [k.roh, ...k.zeilen]), ...m.nach].join('\n'));
    OBO.setzeDaten();
    basisAbriss = OBO.DOK.abriss.text; basisDaten = OBO.DOK.daten.text;
    clearTimeout(ruhe); ruhe = 0;
    if (ganz) zeichnen(); else ruhe = setTimeout(() => { ruhe = 0; if (root.isConnected) { zeichnePlan(); aktualisiere(); } }, 350);
  }

  /* Lage auf der Achse. Die Achse folgt den Kapitelspalten darunter: jedes Kapitel ist oben so breit
     wie seine Spalte, innerhalb des Kapitels zählen die Seiten. Prozente bleiben Anteile am Buch. */
  const SCHMAL = 214, BREIT = 352, NEUKAP = 54, STUFEN = [.5, .67, .8, 1, 1.25, 1.5];
  let zoom = 1, passt = false;                 // passt: „Einpassen“ ist gewählt und folgt der Fensterbreite
  try { const z = localStorage.getItem('obo-zoom'); if (!z || z === 'fit') passt = true; else if (+z > 0) zoom = +z; } catch (e) {}
  const breite = ki => istBreit(ki) ? Math.max(BREIT, SCHMAL * zoom) : SCHMAL * zoom;   // sichtbare Pixel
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
    tools.querySelector('.zoomwert').textContent = Math.round(zoom * 100) + ' %';
    tools.querySelector('[data-zoom="fit"]').setAttribute('aria-pressed', passt);
    tools.querySelector('[data-zoom="100"]').setAttribute('aria-pressed', !passt && Math.abs(zoom - 1) < .005);
  }
  const total = () => kap.reduce((s, k) => s + (+k.seiten || 0), 0) || 1;
  const istBreit = ki => !!sel && sel.ki === ki;
  function lagen() {
    const t = total(); let px = 0;
    kap.forEach((k, ki) => { k._w = (+k.seiten || 0) / t * 100; k._px = px; k._pw = breite(ki); px += k._pw; });
    return px;
  }

  /* Zeitachse */
  function zeichnePlan() {
    const D = OBO.daten, B = lagen() || 1;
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

  /* Kapitelblöcke. „Ändern“ macht den Block an Ort und Stelle zum Editor für seine Angaben. */
  const metaText = (k, t) => `${Math.round((+k.seiten || 0) / t * 100)} % des Buchs`;
  function editorKapitel(k, ki, t) {
    return `<div class="kap-kopf sel ed-offen" data-kap="${ki}" tabindex="0" aria-label="Kapitel ${k.nr} bearbeiten">
      <label class="feld"><span>Kapitel ${k.nr}, Titel</span><input type="text" autocomplete="off" data-f="titel" value="${esc(k.titel)}"></label>
      <div class="zwei">
        <label class="feld"><span>Geschätzte Seiten</span><input type="number" min="0" max="80" data-f="seiten" value="${+k.seiten || 0}"></label>
        <label class="feld"><span>Spannung 1 bis 10</span><input type="number" min="1" max="10" data-f="spannung" value="${+k.spannung || 1}"></label>
      </div>
      <div class="zwei">` + BEREICHE.map(([liste, feld]) => `
        <label class="feld"><span>${feld === 'akt' ? 'Akt' : 'Story Circle'}</span><select data-f="${feld}">${k[feld] < 0 ? '<option value="-1" selected>keiner</option>' : ''}` +
          (OBO.daten[liste] || []).map((a, i) => `<option value="${i}" ${k[feld] === i ? 'selected' : ''}>${i + 1}${feld === 'akt' ? '.' : ''} ${esc(a.name)}</option>`).join('') + `</select></label>`).join('') + `
      </div>
      <div class="meta" data-meta="${ki}">${metaText(k, t)}</div>
      <div class="knoepfe"><button class="haupt" data-zu>Fertig</button><button data-kap-schub="-1" ${ki ? '' : 'disabled'} title="Kapitel eine Stelle nach vorn">← Früher</button><button data-kap-schub="1" ${ki < kap.length - 1 ? '' : 'disabled'} title="Kapitel eine Stelle nach hinten">Später →</button><button data-kap-danach>Neues Kapitel danach</button><button class="gefahr" data-kap-weg>Kapitel löschen</button></div>
      <p class="quer"><a href="#/drehbuch/${k.nr}">Im Drehbuch schreiben</a></p>
    </div>`;
  }
  function zeichneBoard() {
    const t = total();
    halter.innerHTML = '<div class="spalten">' + kap.map((k, ki) => `<section class="kap" data-spalte="${ki}" style="width:${breite(ki) / zoom}px;${aktFarbe(k.nr)}">` +
      (istBreit(ki) ? editorKapitel(k, ki, t) : `<div class="kap-kopf" data-kap="${ki}" draggable="true">
        <a href="#/drehbuch/${k.nr}" draggable="false" title="Im Drehbuch öffnen"><h2><span>${k.nr}</span>${esc(k.titel)}</h2></a>
        <button class="aendern" data-aendern="${ki}" aria-label="Kapitel ${k.nr} ändern">Ändern</button>
      </div>`) + '</section>').join('') + '<button class="neukap" data-kap-neu aria-label="Kapitel hinzufügen" title="Kapitel hinzufügen"><b>+</b><span>Kapitel</span></button></div>';
    board.querySelectorAll('.ed-offen').forEach(el => { el.style.zoom = 1 / zoom; });   // der Editor bleibt in Lesegröße
  }
  function aktualisiere() {
    const t = total();
    board.querySelectorAll('[data-meta]').forEach(el => { el.textContent = metaText(kap[+el.dataset.meta], t); });
  }

  function zeichnen() { if (!root.isConnected) return; zoomAn(); zeichnePlan(); zeichneBoard(); }
  const element = s => s && board.querySelector(`.kap-kopf[data-kap="${s.ki}"]`);

  /* Editor öffnen (oder mit null schließen) */
  function waehle(s) {
    sel = s; getippt = false; zeichnen();
    const el = element(s);
    if (el) { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); (el.querySelector('a[href], input') || el).focus({ preventScroll: true }); }
  }
  /* Nur hinzeigen: Sprung aus dem Drehbuch */
  function zeige(s) {
    const el = element(s); if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    el.classList.remove('blitz'); void el.offsetWidth; el.classList.add('blitz');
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
    const i = l.zeilen.findIndex(x => x.trim() === '---');
    if (i >= 0) { m.nach = [...l.zeilen.slice(i), ...m.nach]; l.zeilen = l.zeilen.slice(0, i); }
  }
  function zaehleNeu(weg = []) {
    const folge = kap.map((k, i) => ({ alt: k.frisch ? null : k.nr, nr: i + 1, titel: k.titel, neu: !!k.frisch }));
    kap.forEach((k, i) => {
      k.nr = i + 1; delete k.frisch; k.roh = kopfZeile(k);
      if (!k.zeilen.length || k.zeilen[k.zeilen.length - 1].trim()) k.zeilen.push('');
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
    const k = { nr: 0, frisch: true, titel: 'Neues Kapitel', roh: '**0. Neu.**', zeilen: [''],
      seiten: 8, spannung: nb.spannung ?? 5, akt: nb.akt ?? 0, station: nb.station ?? 0 };
    kap.splice(ki + 1, 0, k); zaehleNeu();
    sel = { ki: ki + 1 }; geaendert(); waehle(sel);
    const t = board.querySelector('.ed-offen [data-f="titel"]'); if (t) { t.focus(); t.select(); }
  }
  function verschiebeKapitel(ki, nach) {
    nach = Math.max(0, Math.min(kap.length - 1, nach));
    if (nach === ki || !kap[ki]) return false;
    OBO.merken(); loeseEnde();
    const offen = sel ? kap[sel.ki] : null;
    const k = kap.splice(ki, 1)[0]; kap.splice(nach, 0, k);
    const l = kap[nach - 1], r = kap[nach + 1];
    // Das Kapitel bleibt in seinem Akt, solange ein Nachbar dazugehört. Sonst gehört es zum Akt davor.
    ['akt', 'station'].forEach(f => { if (!((l && l[f] === k[f]) || (r && r[f] === k[f]))) k[f] = (l || r || k)[f]; });
    zaehleNeu();
    if (offen) sel = { ki: kap.indexOf(offen) };
    geaendert();
    return true;
  }
  async function loescheKapitel(ki) {
    const k = kap[ki], t = drehbuchTeile().teile.find(x => x.nr === k.nr);
    const w = t ? OBO.ohneBilder(t.zeilen.slice(1).join(' ')).split(/\s+/).filter(x => /[A-Za-zÄÖÜäöüß0-9]/.test(x)).length : 0;
    const mit = [];
    if (k.zeilen.some(l => l.trim())) mit.push('seine Szenen im Abriss');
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
  /* Neuer Titel: Kapitelkopf im Abriss und Überschrift im Drehbuch ändern sich gemeinsam. */
  function setzeTitel(k, titel) {
    k.titel = titel.replace(/[\n*]/g, ' '); k.roh = kopfZeile(k);
    const z = OBO.DOK.drehbuch.text.split('\n');
    const i = z.findIndex(l => { const x = l.match(DKOPF); return x && +x[1] === k.nr; });
    if (i >= 0) { z[i] = `## ${k.nr}. ${gross(k.titel)}`; OBO.setze('drehbuch', z.join('\n')); }
  }

  /* Ereignisse */
  root.addEventListener('click', e => {
    const z = s => e.target.closest(s);
    let el;
    if (z('a')) return;
    if (z('[data-zu]')) return schliesse();
    if ((el = z('[data-aendern]'))) return waehle({ ki: +el.dataset.aendern });
    if (z('[data-kap-neu]')) return neuesKapitel(kap.length - 1);
    if (z('[data-kap-danach]')) return neuesKapitel(sel.ki);
    if ((el = z('[data-kap-schub]'))) {
      if (verschiebeKapitel(sel.ki, sel.ki + +el.dataset.kapSchub)) { waehle(sel); const k2 = board.querySelector(`.ed-offen [data-kap-schub="${el.dataset.kapSchub}"]:not(:disabled)`) || board.querySelector('.ed-offen [data-kap-schub]:not(:disabled)'); if (k2) k2.focus({ preventScroll: true }); }
      return;
    }
    if (z('[data-kap-weg]')) return void loescheKapitel(sel.ki);
    if (z('.ed-offen')) return;                                   // im Editor: nichts neu zeichnen
    if (sel && z('.board')) waehle(null);                         // Klick ins Leere schließt den Editor
  });
  function schliesse() { const alt = sel; waehle(null); const a = element(alt); if (a) a.querySelector('a').focus({ preventScroll: true }); }
  board.addEventListener('input', e => {
    const t = e.target;
    if (!sel || !t.closest('.ed-offen')) return;
    if (!getippt) { OBO.merken(); getippt = true; }
    let ganz = false;
    const k = kap[sel.ki], f = t.dataset.f;
    if (f === 'seiten' || f === 'spannung') k[f] = Math.max(0, +t.value || 0);
    else if (f === 'akt' || f === 'station') {                    // Grenze verschieben: Akte bleiben am Stück und in ihrer Reihenfolge
      const v = +t.value; k[f] = v;
      if (v >= 0) kap.forEach((x, xi) => { if (x[f] >= 0 && ((xi < sel.ki && x[f] > v) || (xi > sel.ki && x[f] < v))) x[f] = v; });
      ganz = true;
    } else if (f === 'titel' && t.value.trim()) setzeTitel(k, t.value);
    geaendert(ganz);
    if (ganz) {                                                   // neu gezeichnet: Feld wiederfinden
      const neu = t.dataset.f && board.querySelector(`.ed-offen [data-f="${t.dataset.f}"]`);
      const el = element(sel); if (el) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (neu) neu.focus({ preventScroll: true });
    }
  });
  board.addEventListener('focusout', e => { if (e.target.closest('.ed-offen')) getippt = false; });

  root.addEventListener('keydown', e => {
    const offen = e.target.closest && e.target.closest('.ed-offen');
    if (offen && (e.key === 'Escape' || (e.key === 'Enter' && e.target.tagName === 'INPUT'))) { e.preventDefault(); return schliesse(); }
    const b = !offen && e.altKey && e.target.closest('.kap-kopf');   // Alt + Pfeil links/rechts schiebt das Kapitel
    if (!b || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    const von = +b.dataset.kap, nach = von + (e.key === 'ArrowLeft' ? -1 : 1);
    if (verschiebeKapitel(von, nach)) { const neu = element({ ki: nach }); if (neu) { neu.querySelector('a').focus(); neu.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } }
  });

  /* Ziehen */
  let gezogenKap = null, kapZiel = null;      // Kapitel am Kopf ziehen
  const zeigeKapZiel = (el, seite) => {
    if (kapZiel && (kapZiel.el !== el || kapZiel.seite !== seite)) kapZiel.el.classList.remove('kz-l', 'kz-r');
    kapZiel = el ? { el, seite } : null;
    if (el) el.classList.add(seite < 0 ? 'kz-l' : 'kz-r');
  };
  board.addEventListener('dragstart', e => {
    const kopf = e.target.closest('.kap-kopf');
    if (!kopf || kopf.classList.contains('ed-offen')) return;
    gezogenKap = +kopf.dataset.kap; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'Kapitel ' + kap[gezogenKap].nr);
    const sp = kopf.closest('.kap'); setTimeout(() => sp.classList.add('zieht'), 0);
  });
  board.addEventListener('dragover', e => {
    const sp = gezogenKap !== null && e.target.closest('.kap'); if (!sp) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    const r = sp.getBoundingClientRect();
    zeigeKapZiel(sp, e.clientX < r.left + r.width / 2 ? -1 : 1);
  });
  board.addEventListener('drop', e => {
    if (gezogenKap === null) return;
    e.preventDefault();
    const von = gezogenKap, z = kapZiel; gezogenKap = null; zeigeKapZiel(null);
    if (!z) return;
    const stelle = +z.el.dataset.spalte + (z.seite > 0 ? 1 : 0), nach = stelle > von ? stelle - 1 : stelle;
    if (verschiebeKapitel(von, nach)) { const neu = element({ ki: nach }); if (neu) neu.classList.add('blitz'); }
    else zeichnen();
  });
  board.addEventListener('dragend', () => { gezogenKap = null; zeigeKapZiel(null); board.querySelectorAll('.zieht').forEach(n => n.classList.remove('zieht')); });

  /* Werkzeuge */
  tools.addEventListener('click', e => {
    const zk = e.target.closest('[data-zoom]');
    if (zk) {
      const w = zk.dataset.zoom;
      if (w === 'fit') return setzeZoom(0, true);
      if (w === '100') return setzeZoom(1);
      const stufen = [...new Set([passZoom(), ...STUFEN])].sort((x, y) => x - y);
      const ziel = w === '+' ? stufen.find(s => s > zoom + .005) : stufen.filter(s => s < zoom - .005).pop();
      if (ziel) setzeZoom(ziel);
    }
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
      if (teile[0] === 'kap' && kap.some(k => k.nr === +teile[1])) zeige({ ki: kap.findIndex(k => k.nr === +teile[1]) });
    },
    neu() { lies(); zeichnen(); },
    /* Für das Drehbuch: Kapitel lesen und umbenennen */
    kapitel() { if (!aktuell()) lies(); return kap; },
    benenne(nr, titel) { if (!aktuell()) lies(); const k = kap.find(x => x.nr === nr); if (!k) return; OBO.merken(); setzeTitel(k, titel); geaendert(); },
  };
})();
