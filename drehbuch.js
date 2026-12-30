'use strict';
/* OBO-Studio, Drehbuch: der ganze Text in einem Fenster, immer beschreibbar. Je Kapitel ein Textblock.
   Quelle ist die Drehbuch-Datei. Kapitel beginnen mit „## 4. TITEL“, die Titel gehören der Zeitleiste.
   Absätze trennt eine Leerzeile, **fett**, *kursiv*, <rot>farbig</rot>. Ein Bild steht als eigener Absatz: ![60](bild:kennung),
   die Zahl ist seine Breite in Prozent. Absätze, die niemand anfasst, gehen Zeichen für Zeichen unverändert zurück in die Datei. */
(() => {
  const { esc, DOK } = OBO;
  const BREIT = 50;                                             // Bildbreite, wenn keine angegeben ist
  const MARKE = /!\[([^\]]*)\]\(bild:([a-z0-9]+)\)/g;
  const leer = l => !l.trim();
  /* Farben stehen in der Datei als <rot>…</rot> (Namen: OBO.FARBEN), auf der Seite als <font color>, wie der Browser sie selbst setzt */
  const FN = Object.keys(OBO.FARBEN).join('|');
  const STUECK = new RegExp(`(\\\\\\*|\\\\</?(?:${FN})>|</?(?:${FN})>|\\*{1,3})`), FTAG = new RegExp(`^<(/?)(${FN})>$`), FTEXT = new RegExp(`</?(?:${FN})>`, 'g');
  const farbName = n => { const c = (n.getAttribute('color') || '').toLowerCase(); return Object.keys(OBO.FARBEN).find(f => OBO.FARBEN[f][0] === c) || ''; };

  /* ---------- Datei in Kapitel teilen und wieder zusammensetzen ---------- */
  function teile() {
    const aus = [{ kopf: '', zeilen: [] }];
    DOK.drehbuch.text.split('\n').forEach((l, i) => {
      if (/^## \S/.test(l)) aus.push({ kopf: l, zeilen: [] });
      else if (!i && /^# \S/.test(l)) aus[0].kopf = l;
      else aus[aus.length - 1].zeilen.push(l);
    });
    aus.forEach(t => {
      const x = t.kopf.match(/^##? (?:(\d+)\. )?(.*?)\s*$/);
      t.nr = x && x[1] ? +x[1] : 0; t.titel = x ? x[2] : '';
      let a = 0, b = t.zeilen.length;
      while (a < b && leer(t.zeilen[a])) a++;
      while (b > a && leer(t.zeilen[b - 1])) b--;
      t.text = t.zeilen.slice(a, b).join('\n');
    });
    return aus;
  }
  const fuegeZusammen = ts => ts.flatMap(t => [...(t.kopf ? [t.kopf] : []), ...t.zeilen]).join('\n');

  /* ---------- Text zu HTML ---------- */
  function zuHtml(zeile) {
    const stuecke = zeile.trimEnd().split(STUECK);
    let b = false, i = false, f = '', schief = false, h = '';
    for (const s of stuecke) {
      const m = s && s.match(FTAG);
      if (m) { if (m[1] ? f !== m[2] : f) schief = true; f = m[1] ? '' : m[2]; continue; }
      if (s === '**') b = !b; else if (s === '*') i = !i; else if (s === '***') { b = !b; i = !i; }
      else if (s) { const t = esc(/^\\[*<]/.test(s) ? s.slice(1) : s), k = i ? `<i>${t}</i>` : t, d = b ? `<b>${k}</b>` : k; h += f ? `<font color="${OBO.FARBEN[f][0]}">${d}</font>` : d; }
    }
    return b || i || f || schief ? esc(zeile.trimEnd()) : h;    // Auszeichnung geht nicht auf: so zeigen, wie es dasteht
  }
  const istOrt = t => /^[^a-zäöüß,.]{2,}([,.] .*)?:$/.test(t) && /[A-ZÄÖÜ]/.test(t);
  const faerbe = p => p.classList.toggle('ort', istOrt((p.innerText || p.textContent).split('\n')[0].trim()));
  function absatz(zeilen) {
    const p = document.createElement('p');
    p.innerHTML = zeilen.map(zuHtml).join('<br>') || '<br>';
    p._roh = zeilen.join('\n').trimEnd(); p._html = p.innerHTML;
    if (istOrt(OBO.ohneFarben(zeilen[0]).replace(/\*\*/g, '').trim())) p.className = 'ort';
    return p;
  }
  function bildEl(id, breite) {
    const f = document.createElement('figure');
    f.className = 'tb'; f.contentEditable = 'false'; f.dataset.id = id;
    if (breite) f.dataset.breite = breite;
    f.style.width = (breite || BREIT) + '%';
    f.innerHTML = OBO.bild.html(id) + '<button class="tb-weg" title="Bild aus dem Text nehmen" aria-label="Bild aus dem Text nehmen">×</button><span class="tb-griff" title="Ziehen: größer oder kleiner"></span>';
    scharf.observe(f);
    return f;
  }
  /* Im Text wird die große Fassung gebraucht, die kleine ist nur bis dahin zu sehen */
  const scharf = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    scharf.unobserve(e.target);
    const id = e.target.dataset.id, img = e.target.querySelector('img'); if (!img) return;
    OBO.bild.adresse(id).then(() => OBO.bild.adresse(id, 'gross')).then(u => { if (u) img.src = u; });
  }), { rootMargin: '300px' });
  function zuKnoten(text) {
    const aus = [];
    text.split(/\n[ \t]*\n\s*/).forEach(abs => {
      let lauf = [];
      const zu = () => { if (lauf.length) aus.push(absatz(lauf)); lauf = []; };
      abs.split('\n').forEach(l => {
        const bilder = [...l.matchAll(MARKE)], rest = OBO.ohneBilder(l);
        if (!leer(rest)) lauf.push(rest);
        if (bilder.length) { zu(); bilder.forEach(x => aus.push(bildEl(x[2], Math.min(100, +x[1]) || 0))); }
      });
      zu();
    });
    return aus;
  }

  /* ---------- HTML zurück zu Text. fremd: Eingefügtes aus einem anderen Programm ---------- */
  const BLOCK = /^(P|DIV|H[1-6]|UL|OL|LI|BLOCKQUOTE|SECTION|ARTICLE|HEADER|FOOTER|TABLE|TBODY|THEAD|TR|TD|TH|PRE|HR)$/;
  function zeileZuText(lauf) {
    const s = [];
    lauf.forEach(r => {                                         // Leerraum am Rand gehört nicht in die Auszeichnung
      const [, v, k, n] = r.t.match(/^(\s*)([\s\S]*?)(\s*)$/);
      [[v, false, false, ''], [k, r.b, r.i, r.f], [n, false, false, '']].forEach(([t, b, i, f]) => {
        if (!t) return;
        const l = s[s.length - 1];
        if (l && l.b === b && l.i === i && l.f === f) l.t += t; else s.push({ t, b, i, f });
      });
    });
    for (let j = s.length - 2; j > 0; j--) {                    // fett, Leerzeichen, fett: ein Stück
      const v = s[j - 1], n = s[j + 1];
      if (v && n && leer(s[j].t) && v.b === n.b && v.i === n.i && v.f === n.f) { v.t += s[j].t + n.t; s.splice(j, 2); }
    }
    let b = false, i = false, f = '', h = '';
    const wechsel = (nb, ni, nf) => {                           // die Farbe liegt außen, fett und kursiv darin
      if (nf !== f) { stern(false, false); h += (f ? `</${f}>` : '') + (nf ? `<${nf}>` : ''); f = nf; }
      stern(nb, ni);
    };
    const stern = (nb, ni) => { h += '*'.repeat((nb !== b ? 2 : 0) + (ni !== i ? 1 : 0)); b = nb; i = ni; };
    s.forEach(x => { wechsel(x.b, x.i, x.f); h += x.t.replace(/\*/g, '\\*').replace(FTEXT, '\\$&'); });
    wechsel(false, false, '');
    return h.trim().replace(/^#{1,6}\s+/, '');                  // Überschriften macht nur die Zeitleiste
  }
  function lese(wurzel, fremd = false) {
    const aus = []; let zeilen = [[]];
    const zu = () => {
      let lauf = [];
      const ab = () => { if (lauf.length) aus.push(lauf.join('  \n')); lauf = []; };
      zeilen.forEach(z => { const t = zeileZuText(z); if (t) lauf.push(t); else ab(); });
      ab(); zeilen = [[]];
    };
    const geh = (n, b, i, f) => {
      if (n.nodeType === 3) {
        const t = n.data.replace(/\u200b/g, '').replace(/\u00a0/g, ' ');
        (fremd ? [t.replace(/\s+/g, ' ')] : t.split('\n')).forEach((x, j) => { if (j) zeilen.push([]); if (x) zeilen[zeilen.length - 1].push({ t: x, b, i, f }); });
        return;
      }
      if (n.nodeType !== 1 || /^(STYLE|SCRIPT|TITLE|META|BUTTON)$/.test(n.tagName)) return;
      if (n.tagName === 'BR') return void zeilen.push([]);
      if (n.classList.contains('tb') && /^[a-z0-9]+$/.test(n.dataset.id || '')) { zu(); aus.push(OBO.bildMarke(n.dataset.id, +n.dataset.breite || '')); return; }
      if (n._html !== undefined && n._html === n.innerHTML) { zu(); aus.push(n._roh); return; }
      const g = n.style.fontWeight, block = n !== wurzel && BLOCK.test(n.tagName);
      if (/^(B|STRONG)$/.test(n.tagName)) b = true;
      if (/^(I|EM)$/.test(n.tagName)) i = true;
      if (n.tagName === 'FONT' && n.hasAttribute('color')) f = farbName(n);
      if (g === 'normal' || (+g && +g < 600)) b = false; else if (fremd && (g === 'bold' || +g >= 600)) b = true;
      if (n.style.fontStyle === 'normal') i = false; else if (fremd && n.style.fontStyle === 'italic') i = true;
      if (block) zu();
      n.childNodes.forEach(k => geh(k, b, i, f));
      if (block) zu();
    };
    geh(wurzel, false, false, ''); zu();
    return aus.join('\n\n');
  }

  /* ---------- Seite ---------- */
  const root = document.createElement('div');
  root.className = 'db';
  root.innerHTML = '<article class="dbblatt"></article>';
  const blatt = root.firstChild;
  const tools = document.createElement('div');
  tools.className = 'toolreihe';
  tools.innerHTML = `<select data-kapitel aria-label="Zum Kapitel"></select>
    <button data-fett aria-pressed="false" title="Markierten Text fett setzen (Cmd+B)"><b>Fett</b></button>
    <button data-kursiv aria-pressed="false" title="Markierten Text kursiv setzen (Cmd+I)"><i>Kursiv</i></button>
    <span class="farbwahl"><button data-farbe aria-expanded="false" title="Markierten Text färben">Farbe</button><span class="farbfeld" hidden>${
      Object.entries(OBO.FARBEN).map(([k, [c, n]]) => `<button data-f="${k}"><i style="background:${c}"></i>${n}</button>`).join('')}<button data-f=""><i></i>Ohne Farbe</button></span></span>
    <button data-hoch title="Bild vom Gerät an die Schreibstelle setzen">Bild hochladen</button>
    <button data-bib title="Vorhandenes Bild an die Schreibstelle setzen">Bibliothek</button>
    <button data-kopie title="Ganzes Drehbuch für Google Docs kopieren">Kopieren</button>`;
  const wahl = tools.querySelector('[data-kapitel]'), fett = tools.querySelector('[data-fett]'), kursiv = tools.querySelector('[data-kursiv]'), farbKnopf = tools.querySelector('[data-farbe]'), farbFeld = tools.querySelector('.farbfeld');
  let T = [], wartet = null, timer = 0, rollt = 0, gezeichnet = false;
  let schritt = { t: null, anfang: 0, ende: 0 };                // zusammenhängendes Schreiben ist ein Schritt für „Rückgängig“
  let bildSchritt = false;                                      // zuletzt ein Bild geändert: Cmd+Z geht dann über „Rückgängig“
  let merkStelle = null;

  const kapitelNamen = () => new Map(OBO.seiten.zeitleiste.kapitel().map(k => [k.nr, k.titel]));
  function fuelle(t) {
    const k = zuKnoten(t.text);
    t.feld.replaceChildren(...(k.length ? k : [absatz([''])]));
    letzterAbsatz(t.feld);
    t.gelesen = lese(t.feld); maleBald(t.feld);
  }
  const leererAbsatz = () => { const p = document.createElement('p'); p.innerHTML = '<br>'; return p; };
  function letzterAbsatz(feld) { if (!feld.lastElementChild || feld.lastElementChild.classList.contains('tb')) feld.append(leererAbsatz()); }   // nach einem Bild weiterschreiben können

  /* Seite an die Datei angleichen. Nur Kapitel, deren Text sich geändert hat, werden neu gefüllt. */
  function gleicheAb() {
    const neu = teile(), namen = kapitelNamen();
    const gleich = gezeichnet && neu.length === T.length && neu.every((t, i) => t.nr === T[i].nr && !!t.kopf === !!T[i].kopf);
    if (!gleich) {
      blatt.replaceChildren(...neu.map((t, i) => {
        const s = document.createElement('section');
        s.className = 'dbkap'; s.dataset.i = i;
        s.innerHTML = (t.nr ? `<header><a href="#/zeitleiste/kap/${t.nr}" title="In der Zeitleiste zeigen">${t.nr}</a><input type="text" autocomplete="off" aria-label="Titel von Kapitel ${t.nr}"></header>`
          : t.kopf ? '<header><h2></h2></header>' : '') +
          '<div class="feldtext" contenteditable="true" role="textbox" aria-multiline="true" spellcheck="true" lang="de"></div>';
        t.el = s; t.feld = s.querySelector('.feldtext');
        return s;
      }));
      document.execCommand('defaultParagraphSeparator', false, 'p');
      try { document.execCommand('styleWithCSS', false, false); } catch (e) {}
    }
    neu.forEach((t, i) => {
      const alt = gleich ? T[i] : null;
      if (alt) { t.el = alt.el; t.feld = alt.feld; t.gelesen = alt.gelesen; }
      if (!alt || alt.text !== t.text) fuelle(t);
      t.name = (t.nr && namen.get(t.nr)) || OBO.plain(t.titel);
      const kopf = t.el.querySelector('input, h2');
      if (kopf) { if (kopf.tagName === 'INPUT') kopf.value = t.name; else kopf.textContent = t.name; }
      t.feld.setAttribute('aria-label', t.name || 'Text');
    });
    T = neu; gezeichnet = true;
    wahl.innerHTML = T.map((t, i) => t.nr || t.kopf ? `<option value="${i}">${t.nr ? t.nr + '. ' : ''}${esc(t.name)}</option>` : '').join('');
    zeigeOrt();
  }

  /* ---------- Merken und Sichern: beim Tippen nur vormerken, gelesen wird in der Tipp-Pause ---------- */
  const teilVon = n => { const s = n && (n.nodeType === 1 ? n : n.parentElement); const k = s && s.closest('.dbkap'); return k && blatt.contains(k) ? T[+k.dataset.i] : null; };
  function vormerken(t) {
    if (wartet && wartet !== t) sichere();
    if (!wartet) { wartet = t; OBO.beschaeftigt++; OBO.status('Ungespeichert'); }   // solange nichts von außen nachladen
    clearTimeout(timer); timer = setTimeout(sichere, 400);
    maleBald(t.feld);
  }
  function sichere() {
    if (!wartet) return;
    const t = wartet; wartet = null; clearTimeout(timer); OBO.beschaeftigt--;
    t.feld.querySelectorAll(':scope > p').forEach(faerbe);
    const text = lese(t.feld);
    if (text === t.gelesen) return void (DOK.drehbuch.dirty || OBO.status('Gespeichert'));
    const ts = teile(), i = T.indexOf(t), z = ts[i];
    if (!z || z.nr !== t.nr || ts.length !== T.length) return OBO.melde('Die Kapitel wurden inzwischen an anderer Stelle umgebaut. Kopiere deinen letzten Text und lade die Seite neu.', 9000);
    if (z.text !== t.text) OBO.melde('Dieses Kapitel wurde gleichzeitig an anderer Stelle geändert. Es gilt deine Fassung, die andere steht im Verlauf auf GitHub.', 9000);
    const jetzt = Date.now();
    if (schritt.t !== t || bildSchritt || jetzt - schritt.ende > 4000 || jetzt - schritt.anfang > 20000) { OBO.merken(); schritt = { t, anfang: jetzt }; }
    schritt.ende = jetzt;
    z.zeilen = [...(z.kopf ? [''] : []), ...(text ? [...text.split('\n'), ''] : [])];
    t.gelesen = t.text = text;
    OBO.setze('drehbuch', fuegeZusammen(ts));
  }

  /* ---------- Was auf der Seite steht: Rede und Erzählertext in Violett ----------
     Fett ein Name mit Doppelpunkt am Zeilenanfang, dahinter Text in Anführungszeichen: beides wird gefärbt, bis die Anführung zugeht.
     Gefärbt wird über die Hervorhebungen des Browsers. Der Text und die Datei bleiben unberührt, der Cursor auch.
     Kennt der Browser die nicht (iPad vor 17.2), liegt eine Farbfläche über den Stellen, die nur die schwarze Schrift umfärbt (Klasse „folie“). */
  const farbe = window.Highlight && window.CSS && CSS.highlights ? new Highlight() : null;
  if (farbe) CSS.highlights.set('rede', farbe);
  const ZU = { '„': '“”"', '“': '”"', '"': '"', '»': '«', '«': '»' };
  const NAME = /(^|[\n\u2029])([^\S\n\u2029]*)([^:„“”"»«()\n\u2029]{1,60}?)[^\S\n\u2029]*(?:\([^)\n\u2029]*\)[^\S\n\u2029]*)?:/g;
  const SVG = 'http://www.w3.org/2000/svg';
  const waechter = farbe ? null : new ResizeObserver(es => es.forEach(e => legeFolie(e.target)));   // neuer Umbruch, Bild geladen, Seite wieder da
  function legeFolie(feld) {
    if (!feld.isConnected) return;
    let s = feld.nextElementSibling;
    if (!s) { s = document.createElementNS(SVG, 'svg'); s.setAttribute('class', 'folie'); s.setAttribute('aria-hidden', 'true'); s.append(document.createElementNS(SVG, 'path')); feld.after(s); }
    const f = feld.getBoundingClientRect(), n = x => Math.round(x * 10) / 10;
    let d = '';
    (feld._rede || []).forEach(x => { for (const r of x.getClientRects()) if (r.width) d += `M${n(r.left - f.left)} ${n(r.top - f.top)}h${n(r.width)}v${n(r.height)}h${n(-r.width)}z`; });
    s.style.height = f.height + 'px';
    if (s.firstChild.getAttribute('d') !== d) s.firstChild.setAttribute('d', d);
  }
  function faerbeRede(feld) {
    if (farbe) (feld._rede || []).forEach(x => farbe.delete(x));
    const teil = []; let text = '';                             // ein Text für das ganze Kapitel, dazu wo jedes Stück steht
    const geh = (n, fett, bunt) => {
      if (n.nodeType === 3) { teil.push({ n, a: text.length, fett, bunt }); text += n.data; return; }
      if (n.nodeType !== 1 || n.classList.contains('tb')) return;
      if (n.tagName === 'BR') { text += '\n'; return; }
      const g = n.style.fontWeight;
      if (/^(B|STRONG)$/.test(n.tagName)) fett = true;
      if (g === 'normal' || (+g && +g < 600)) fett = false;
      if (n.tagName === 'FONT' && n.hasAttribute('color')) bunt = !!farbName(n);
      n.childNodes.forEach(k => geh(k, fett, bunt));
      if (/^(P|DIV)$/.test(n.tagName)) text += '\u2029';
    };
    geh(feld, false, false);
    const bei = (i, ende) => teil.find(t => ende ? i > t.a && i <= t.a + t.n.length : i >= t.a && i < t.a + t.n.length);
    const alleFett = (a, b) => teil.every(t => t.fett || t.a >= b || t.a + t.n.length <= a || !text.slice(Math.max(a, t.a), Math.min(b, t.a + t.n.length)).trim());
    const neu = [], male = (a, b) => {                          // selbst gefärbte Stellen behalten ihre Farbe
      const x = teil.find(t => t.bunt && t.n.length && t.a < b && t.a + t.n.length > a);
      if (!x) return streiche(a, b);
      if (x.a > a) streiche(a, x.a);
      if (x.a + x.n.length < b) male(x.a + x.n.length, b);
    };
    const streiche = (a, b) => {
      const x = bei(a), y = bei(b, true); if (!x || !y) return;
      const r = document.createRange(); r.setStart(x.n, a - x.a); r.setEnd(y.n, b - y.a); neu.push(r); if (farbe) farbe.add(r);
    };
    NAME.lastIndex = 0;
    for (let m; (m = NAME.exec(text));) {
      const a = m.index + m[1].length + m[2].length, b = a + m[3].length, punkt = NAME.lastIndex;
      if (!m[3].trim() || !alleFett(a, b)) { NAME.lastIndex = Math.max(m.index + 1, b); continue; }
      let i = punkt, erste = true;
      for (;;) {                                                // nach einer Regieanweisung in Klammern kann die Rede weitergehen
        const auf = text.slice(i).match(erste ? /^\s*(?:\([^)\n\u2029]*\)\s*)?([„“"»«])/ : /^[^\S\n\u2029]*\([^)\n\u2029]*\)[^\S\n\u2029]*([„“"»«])/);
        if (!auf) break;
        const von = i + auf[0].length - 1, zu = ZU[auf[1]];
        let bis = von + 1;
        while (bis < text.length && !zu.includes(text[bis]) && text[bis] !== '„') bis++;
        if (bis < text.length && zu.includes(text[bis])) bis++;
        else { bis = text.indexOf('\u2029', von); if (bis < 0) bis = text.length; }   // noch nicht geschlossen: bis zum Ende des Absatzes
        if (erste) { if (b === punkt - 1) male(a, punkt); else { male(a, b); male(punkt - 1, punkt); } }
        male(von, bis);
        i = bis; erste = false;
      }
      NAME.lastIndex = Math.max(punkt - 1, i - 1);
    }
    feld._rede = neu;
    if (!farbe) { legeFolie(feld); waechter.observe(feld); }
  }
  let malT = 0; const malen = new Set();
  function maleBald(feld) { malen.add(feld); if (!malT) malT = setTimeout(() => { malT = 0; malen.forEach(faerbeRede); malen.clear(); }, 150); }

  /* ---------- Schreibstelle ---------- */
  const setzeCursor = el => { const r = document.createRange(), s = getSelection(); r.selectNodeContents(el); r.collapse(true); s.removeAllRanges(); s.addRange(r); };
  const kindVon = (feld, n) => { while (n && n.parentNode !== feld) n = n.parentNode; return n; };
  document.addEventListener('selectionchange', () => {
    if (OBO.aktiv !== OBO.seiten.drehbuch) return;
    const s = getSelection(); if (!s.rangeCount) return;
    const r = s.getRangeAt(0), n = r.endContainer.nodeType === 1 ? r.endContainer : r.endContainer.parentElement;
    const feld = n && n.closest('.feldtext'); if (!feld || !blatt.contains(feld)) return;
    merkStelle = r.cloneRange();
    [[fett, 'bold'], [kursiv, 'italic']].forEach(([k, c]) => { const an = String(document.queryCommandState(c)); if (k.getAttribute('aria-pressed') !== an) k.setAttribute('aria-pressed', an); });
  });
  /* Wohin kommt ein Bild? Hinter den Absatz mit dem Cursor, sonst dorthin, wo gerade gelesen wird. */
  function schreibstelle() {
    const n = merkStelle && merkStelle.endContainer;
    if (n && blatt.contains(n)) { const t = teilVon(n), k = kindVon(t.feld, n); return { t, nach: k || t.feld.children[merkStelle.endOffset - 1] || t.feld.lastElementChild }; }
    const r = root.getBoundingClientRect(); return stelleBei(r.top + r.height / 2);
  }
  function stelleBei(y) {
    const t = T.find(x => x.el.getBoundingClientRect().bottom > y) || T[T.length - 1];
    let nach = null;
    for (const k of t.feld.children) { const r = k.getBoundingClientRect(); if (r.top + r.height / 2 > y) break; nach = k; }
    return { t, nach };
  }
  function setzeKnoten({ t, nach }, knoten) {
    if (!knoten.length) return false;
    t = T.find(x => x.feld === t.feld);                         // die Seite kann inzwischen neu angeglichen sein
    if (!t || (nach && nach.parentNode !== t.feld)) return false;
    const platz = nach && nach.tagName === 'P' && !nach.textContent.trim() && !nach.querySelector('img');   // leerer Absatz: der Inhalt kommt an seine Stelle
    if (!nach) t.feld.prepend(...knoten); else if (platz) nach.before(...knoten); else nach.after(...knoten);
    letzterAbsatz(t.feld);
    vormerken(t); sichere(); bildSchritt = true;
    const danach = knoten[knoten.length - 1].nextElementSibling;
    if (danach && danach.tagName === 'P') { t.feld.focus({ preventScroll: true }); setzeCursor(danach); }
    knoten[0].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return true;
  }
  function setzeBilder(stelle, ids) {
    if (ids.length && !setzeKnoten(stelle, ids.map(id => bildEl(id)))) OBO.melde('Die Stelle gibt es nicht mehr. Die Bilder liegen in der Bibliothek unter „Ohne Platz“.', 6000);
  }

  /* ---------- Eingaben ---------- */
  blatt.addEventListener('input', e => {
    const feld = e.target.closest('.feldtext'); if (!feld) return;
    if (!feld.firstElementChild ? !feld.textContent : feld.children.length === 1 && feld.firstElementChild.tagName === 'BR' && !feld.textContent) { const p = leererAbsatz(); feld.replaceChildren(p); setzeCursor(p); }
    const t = teilVon(feld); vormerken(t);
    if (bildSchritt) { bildSchritt = false; schritt.t = null; }
  });
  blatt.addEventListener('beforeinput', e => {                  // gespeichert werden nur fett, kursiv und die eigenen Farben
    if (/^format(?!Bold|Italic|Remove|FontColor)/.test(e.inputType)) e.preventDefault();
  });
  blatt.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } return; }
    if (bildSchritt && (e.metaKey || e.ctrlKey) && !e.shiftKey && e.key === 'z') { e.preventDefault(); e.stopPropagation(); OBO.zurueck(); bildSchritt = false; }
  });
  blatt.addEventListener('change', e => {
    if (e.target.tagName !== 'INPUT') return;
    const t = teilVon(e.target), titel = e.target.value.trim();
    sichere();
    if (titel && titel !== t.name) OBO.seiten.zeitleiste.benenne(t.nr, titel);
    gleicheAb();
  });
  blatt.addEventListener('paste', async e => {
    const feld = e.target.closest && e.target.closest('.feldtext'); if (!feld) return;
    const d = e.clipboardData; if (!d) return;
    const html = d.getData('text/html'), klar = d.getData('text/plain'), dateien = [...d.files].filter(OBO.bild.istBild);
    e.preventDefault();
    if (dateien.length && !klar.trim()) { const s = schreibstelle(); return setzeBilder(s, await OBO.bild.nimm(dateien)); }
    const text = html ? lese(new DOMParser().parseFromString(html, 'text/html').body, true)
      : OBO.ohneBilder(klar.replace(/\r/g, '')).split('\n').map(l => l.replace(/^#{1,6}\s+/, '')).join('\n');
    const knoten = zuKnoten(text).filter(k => !k.classList.contains('tb') || OBO.verz.bilder[k.dataset.id]);
    if (!knoten.length) return;
    if (knoten.some(k => k.classList.contains('tb'))) return void setzeKnoten(schreibstelle(), knoten);
    if (knoten.length === 1) document.execCommand('insertHTML', false, (/^\s/.test(klar) ? ' ' : '') + knoten[0].innerHTML + (/[^\S\n]$/.test(klar) ? '&nbsp;' : ''));
    else document.execCommand('insertHTML', false, knoten.map(k => `<p>${k.innerHTML}</p>`).join(''));
  });

  /* Bild: am Griff ziehen ändert die Breite, × nimmt es aus dem Text, Doppelklick öffnet es groß */
  blatt.addEventListener('pointerdown', e => {
    const g = e.target.closest('.tb-griff'); if (!g) return;
    e.preventDefault();
    const f = g.parentNode, t = teilVon(f), x = e.clientX, w = f.offsetWidth, ganz = t.feld.clientWidth;
    let p = 0;
    g.setPointerCapture(e.pointerId); f.classList.add('zieht');
    const zieh = ev => { p = Math.max(10, Math.min(100, Math.round((w + ev.clientX - x) / ganz * 100))); f.style.width = p + '%'; };
    const ende = () => {
      g.removeEventListener('pointermove', zieh); f.classList.remove('zieht');
      if (!p || p === (+f.dataset.breite || BREIT)) return;
      f.dataset.breite = p; vormerken(t); sichere(); bildSchritt = true;
    };
    g.addEventListener('pointermove', zieh);
    g.addEventListener('lostpointercapture', ende, { once: true });
  });
  blatt.addEventListener('click', e => {
    const weg = e.target.closest('.tb-weg'); if (!weg) return;
    const f = weg.parentNode, t = teilVon(f);
    f.remove(); vormerken(t); sichere(); bildSchritt = true;
    OBO.melde('Bild aus dem Text genommen. Es bleibt in der Bibliothek.');
  });
  blatt.addEventListener('dblclick', e => { const f = e.target.closest('.tb'); if (f) OBO.bild.gross([f.dataset.id]); });

  /* Bilddatei in den Text ziehen: ein Strich zeigt, wo sie landet */
  const strich = document.createElement('div'); strich.className = 'dbstrich'; strich.hidden = true; root.append(strich);
  root.addEventListener('dragover', e => {
    if (!OBO.bild.mitDateien(e)) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
    const { t, nach } = stelleBei(e.clientY), r = root.getBoundingClientRect(), f = t.feld.getBoundingClientRect();
    strich.hidden = false;
    strich.style.cssText = `top:${(nach ? nach.getBoundingClientRect().bottom + 4 : f.top) - r.top + root.scrollTop}px;left:${f.left - r.left}px;width:${f.width}px`;
  });
  root.addEventListener('dragleave', e => { if (!root.contains(e.relatedTarget)) strich.hidden = true; });
  root.addEventListener('drop', async e => {
    strich.hidden = true;
    if (!OBO.bild.mitDateien(e)) return;
    e.preventDefault(); e.stopPropagation();
    const s = stelleBei(e.clientY); setzeBilder(s, await OBO.bild.nimm([...e.dataTransfer.files]));
  });

  /* ---------- Werkzeuge ---------- */
  tools.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });   // Markierung im Text behalten
  function zeichneAus(befehl, wert = null) {
    if (!merkStelle || !blatt.contains(merkStelle.endContainer)) return OBO.melde('Erst Text im Drehbuch markieren.');
    const s = getSelection();
    if (!s.rangeCount || !blatt.contains(s.anchorNode)) { teilVon(merkStelle.endContainer).feld.focus({ preventScroll: true }); s.removeAllRanges(); s.addRange(merkStelle); }
    if (befehl === 'foreColor' && s.isCollapsed) return OBO.melde('Erst Text markieren, dann die Farbe wählen.');
    document.execCommand(befehl, false, wert);
  }
  const farbAuf = auf => { farbFeld.hidden = !auf; farbKnopf.setAttribute('aria-expanded', auf); };
  document.addEventListener('pointerdown', e => { if (!farbFeld.hidden && !e.target.closest('.farbwahl')) farbAuf(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !farbFeld.hidden) farbAuf(false); });
  tools.addEventListener('click', async e => {
    const z = s => e.target.closest(s);
    if (z('[data-fett]')) zeichneAus('bold');
    else if (z('[data-kursiv]')) zeichneAus('italic');
    else if (z('[data-farbe]')) farbAuf(farbFeld.hidden);
    else if (z('[data-f]')) { const f = z('[data-f]').dataset.f; farbAuf(false); zeichneAus('foreColor', f ? OBO.FARBEN[f][0] : '#17181c'); }
    else if (z('[data-hoch]') || z('[data-bib]')) {
      const s = schreibstelle();
      setzeBilder(s, await (z('[data-hoch]') ? OBO.bild.waehle() : OBO.bild.hinzu()));
    } else if (z('[data-kopie]')) {
      sichere();
      const md = DOK.drehbuch.text, ok = await OBO.kopiere(OBO.mitFarben(OBO.mdZuHtml(md)), OBO.ohneFarben(OBO.ohneBilder(md)));
      OBO.melde(ok ? 'Drehbuch kopiert. In Google Docs mit Cmd+V einfügen.' : 'Kopieren hat nicht geklappt.');
    }
  });
  const rolleZu = t => { root.scrollTop += t.el.getBoundingClientRect().top - root.getBoundingClientRect().top; rollt = root.scrollTop; zeigeOrt(); };
  wahl.addEventListener('change', () => { if (T[+wahl.value]) rolleZu(T[+wahl.value]); });
  function zeigeOrt() {
    if (!root.isConnected) return;
    const oben = root.getBoundingClientRect().top + 90;
    let i = 0; T.forEach((t, j) => { if (t.el.getBoundingClientRect().top <= oben) i = j; });
    if (T[i] && !T[i].kopf) i = Math.min(1, T.length - 1);
    wahl.value = i;
  }
  let rahmen = 0;
  root.addEventListener('scroll', () => { rollt = root.scrollTop; if (!rahmen) rahmen = requestAnimationFrame(() => { rahmen = 0; zeigeOrt(); }); }, { passive: true });
  addEventListener('pagehide', sichere);

  OBO.seiten.drehbuch = {
    root, tools,
    zeige(teil) {
      const zurueck = rollt;
      sichere(); gleicheAb();
      const t = T.find(x => x.nr && x.nr === +teil[0]);
      if (t) rolleZu(t); else { root.scrollTop = zurueck; zeigeOrt(); }
    },
    neu(grund) { if (grund === 'bild') return; sichere(); gleicheAb(); if (grund === 'zurueck') { schritt.t = null; bildSchritt = false; } },
    verlasse() { farbAuf(false); if (blatt.contains(document.activeElement)) document.activeElement.blur(); sichere(); },
    vorZurueck() { sichere(); return false; },
  };
})();
