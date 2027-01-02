'use strict';
/* OBO-Studio, Kern: Dateien laden und speichern, Rückgängig, Seitenwechsel, gemeinsame Helfer.
   Texte, Begleitdaten und Bilder liegen in einem privaten GitHub-Repository.
   Der Browser spricht direkt mit GitHub, dazwischen gibt es keinen eigenen Server. */
const OBO = (() => {
  const SCHLUESSEL = ['abriss', 'drehbuch', 'daten', 'bilder'];
  const TEXTE = ['abriss', 'drehbuch', 'daten'];          // was „Rückgängig“ zurückholt
  const DOK = {
    abriss: { name: 'Der Abriss', text: '', hash: '', dirty: false },
    drehbuch: { name: 'Das Drehbuch', text: '', hash: '', dirty: false },
    daten: { name: 'Die Zeitleisten-Daten', text: '', hash: '', dirty: false },
    bilder: { name: 'Das Bilderverzeichnis', text: '', hash: '', dirty: false },
  };
  const $ = id => document.getElementById(id);
  const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pause = ms => new Promise(f => setTimeout(f, ms));
  const o = { DOK, $, esc, pause, daten: {}, verz: { bilder: {}, ordner: [] }, seiten: {}, aktiv: null, beschaeftigt: 0 };

  /* Text. Ein Bild steht im Text als Marke ![](bild:kennung). Angezeigt wird die Marke nie, nur das Bild. */
  const BILD = /[ \t]*!\[[^\]]*\]\(bild:([a-z0-9]+)\)/g;
  o.bilderIn = t => [...t.matchAll(BILD)].map(m => m[1]);
  o.ohneBilder = t => t.replace(BILD, '');
  o.bildMarke = (id, breite = '') => `![${breite}](bild:${id})`;      // breite in Prozent, nur im Drehbuch
  /* Textfarben, nur im Drehbuch: <rot>Text</rot>. Violett fehlt, das trägt die Rede von selbst. */
  o.FARBEN = { violett: ['#5b40b8', 'Violett'], rot: ['#c62828', 'Rot'], orange: ['#b35900', 'Orange'], gruen: ['#2e7d32', 'Grün'], blau: ['#1565c0', 'Blau'], grau: ['#6b7178', 'Grau'] };
  const FN = Object.keys(o.FARBEN).join('|'), FMARKE = new RegExp(`(\\\\)?</?(?:${FN})>`, 'g');
  o.ohneFarben = t => t.replace(FMARKE, (m, geschuetzt) => geschuetzt ? m.slice(1) : '');
  o.mitFarben = h => h.replace(new RegExp(`(?<!\\\\)&lt;(${FN})&gt;(.*?)(?<!\\\\)&lt;/\\1&gt;`, 'g'), (m, f, t) => `<span style="color:${o.FARBEN[f][0]}">${t}</span>`)
    .replace(new RegExp(`\\\\(&lt;/?(?:${FN})&gt;)`, 'g'), '$1');
  o.inline = t => esc(o.ohneBilder(t)).replace(/\\\*/g, '&#42;')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '<i>$1</i>');
  o.plain = t => o.ohneFarben(o.ohneBilder(t)).replace(/(?<!\\)\*/g, '').replace(/\\\*/g, '*');
  o.slug = t => t.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  /* Markdown als schlichtes HTML für die Zwischenablage (Google Docs) */
  o.mdZuHtml = md => {
    const z = o.ohneBilder(md).split('\n'), aus = [];
    const zellen = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
    const rand = 'border:1px solid #000;padding:4px 8px;text-align:left;vertical-align:top';
    const istText = l => l.trim() && l.trim() !== '---' && !/^(# |## |- |\|)/.test(l);
    let i = 0;
    while (i < z.length) {
      const l = z[i];
      if (!l.trim()) i++;
      else if (l.startsWith('# ')) { aus.push(`<h1>${o.inline(l.slice(2))}</h1>`); i++; }
      else if (l.startsWith('## ')) { aus.push(`<h2>${o.inline(l.slice(3))}</h2>`); i++; }
      else if (l.trim() === '---') { aus.push('<hr>'); i++; }
      else if (l.startsWith('- ')) {
        aus.push('<ul>');
        while (i < z.length && z[i].startsWith('- ')) aus.push(`<li>${o.inline(z[i++].slice(2))}</li>`);
        aus.push('</ul>');
      } else if (l.startsWith('|')) {
        aus.push(`<table style="border-collapse:collapse"><tr>${zellen(l).map(c => `<th style="${rand}">${o.inline(c)}</th>`).join('')}</tr>`);
        i += 2;
        while (i < z.length && z[i].startsWith('|')) aus.push(`<tr>${zellen(z[i++]).map(c => `<td style="${rand}">${o.inline(c)}</td>`).join('')}</tr>`);
        aus.push('</table>');
      } else {
        const teile = [];
        while (i < z.length && istText(z[i])) teile.push(o.inline(z[i++].trimEnd()));
        aus.push(`<p>${teile.join('<br>')}</p>`);
      }
    }
    return aus.join('\n');
  };
  o.kopiere = async (html, text) => {
    try {
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([text], { type: 'text/plain' }),
      })]);
      return true;
    } catch (e) {
      const k = document.createElement('div');
      k.style.cssText = 'position:fixed;left:-9999px;top:0;color:#000;background:#fff;font:11pt Arial';
      k.innerHTML = html; document.body.appendChild(k);
      const r = document.createRange(); r.selectNodeContents(k);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e2) {}
      s.removeAllRanges(); k.remove();
      return ok;
    }
  };

  /* Meldungen und Rückfragen */
  o.melde = (t, dauer = 2600) => {
    const el = $('toast'); el.textContent = t; el.classList.add('an');
    clearTimeout(o.melde.t); o.melde.t = setTimeout(() => el.classList.remove('an'), dauer);
  };
  function status(t, schlecht) { const el = $('status'); el.textContent = t; el.classList.toggle('schlecht', !!schlecht); }
  o.status = status;
  const uhr = () => new Date().toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' });
  /* Rückfrage im eigenen Fenster. Ohne Feld: wahr oder falsch. Mit Feld: der eingegebene Text oder null. */
  o.frage = ({ titel = '', text = '', ja = 'OK', nein = 'Abbrechen', gefahr = false, feld = null, wert = '', liste = null }) => new Promise(fertig => {
    const d = document.createElement('dialog');
    d.className = 'frage';
    d.innerHTML = `<form method="dialog">${titel ? `<h2>${esc(titel)}</h2>` : ''}${text ? `<p>${esc(text)}</p>` : ''}` +
      (feld !== null ? `<label class="feld"><span>${esc(feld)}</span><input type="text" value="${esc(wert)}" ${liste ? 'list="frageliste"' : ''} autocomplete="off"></label>` +
        (liste ? `<datalist id="frageliste">${liste.map(x => `<option value="${esc(x)}">`).join('')}</datalist>` : '') : '') +
      `<div class="knoepfe"><button type="button" data-nein>${esc(nein)}</button><button class="haupt ${gefahr ? 'rot' : ''}" value="ja">${esc(ja)}</button></div></form>`;
    document.body.appendChild(d);
    d.querySelector('[data-nein]').onclick = () => d.close('nein');
    d.addEventListener('click', e => { if (e.target === d) d.close('nein'); });
    d.addEventListener('close', () => {
      const ok = d.returnValue === 'ja', ein = d.querySelector('input');
      d.remove();
      fertig(feld !== null ? (ok && ein.value.trim() ? ein.value.trim() : null) : ok);
    });
    d.showModal();
    const ein = d.querySelector('input'); if (ein) { ein.focus(); ein.select(); }
  });

  /* Lager: das private GitHub-Repository. lies, schreibe (null heißt: inzwischen von woanders geändert), stand,
     dazu stapel (mehrere Dateien in einem Schritt, für Bilder) und bild (eine Bilddatei holen). */
  class Abgewiesen extends Error {}
  const MERK = 'obo-schluessel';
  const zuB64 = t => { const b = new TextEncoder().encode(t); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
  const ausB64 = t => new TextDecoder().decode(Uint8Array.from(atob(t.replace(/\s/g, '')), c => c.charCodeAt(0)));
  const lager = {
    takt: 20000, verzug: 2500, cfg: null, etag: '', letzter: null, ruheBis: 0, kette: Promise.resolve(),
    gestoert: 'Nicht gespeichert. Keine Verbindung zu GitHub. Neuer Versuch folgt.',
    getrennt: 'Keine Verbindung zu GitHub.',
    async bereit() {
      const r = await fetch('online.json', { cache: 'no-store' });
      if (!r.ok) throw new Error('online.json fehlt.');
      this.cfg = await r.json();
      if (!this.cfg.besitzer || !this.cfg.ablage) throw new Error('Der Zugang ist noch nicht eingerichtet.');
      if (this.cfg.takt) this.takt = this.cfg.takt;
      if (this.cfg.verzug) this.verzug = this.cfg.verzug;
    },
    /* Schreiben immer nacheinander: GitHub verträgt keine gleichzeitigen Änderungen am selben Zweig. */
    reihe(fn) { const p = this.kette.then(fn); this.kette = p.catch(() => {}); return p; },
    zweig() { return encodeURIComponent(this.cfg.zweig); },
    async ruf(pfad, opt = {}, fehltErlaubt = false) {
      const c = this.cfg;
      const r = await fetch(`${c.api || 'https://api.github.com'}/repos/${c.besitzer}/${c.ablage}${pfad}`, Object.assign({ cache: 'no-store' }, opt, {
        headers: Object.assign({ Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + (localStorage.getItem(MERK) || '') }, opt.headers),
      }));
      if (r.status === 401) throw new Abgewiesen('GitHub kennt diesen Schlüssel nicht. Er ist unvollständig kopiert, abgelaufen oder gelöscht.');
      if (r.status === 429 || (r.status === 403 && r.headers.get('retry-after'))) {
        const e = new Error('GitHub bremst gerade. Gleich geht es weiter.');
        e.warte = Math.min(120, +r.headers.get('retry-after') || 30);
        throw e;
      }
      if (r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0') throw new Error('GitHub lässt gerade keine Anfragen mehr zu. In einer Stunde geht es wieder.');
      if (r.status === 404 && fehltErlaubt) return r;
      if (r.status === 403 || r.status === 404) throw new Abgewiesen('Der Schlüssel ist gültig, darf aber nicht an dieses Repository. Beim Erzeugen muss das Repository ausgewählt und „Contents“ auf „Read and write“ gestellt sein.');
      return r;
    },
    sende(pfad, methode, koerper) {
      return this.ruf(pfad, { method: methode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(koerper) });
    },
    async gut(r) { if (!r.ok) throw new Error('GitHub meldet Fehler ' + r.status); return r.json(); },
    async lies(k) {
      const j = await this.gut(await this.ruf(`/contents/${encodeURI(this.cfg.pfade[k])}?ref=${this.zweig()}`));
      return { text: ausB64(j.content), hash: j.sha };
    },
    schreibe(k, text, basis, erzwingen) {
      return this.reihe(async () => {
        if (erzwingen) basis = (await this.lies(k)).hash;
        const r = await this.sende('/contents/' + encodeURI(this.cfg.pfade[k]), 'PUT',
          { message: 'Studio: ' + DOK[k].name, content: zuB64(text), sha: basis, branch: this.cfg.zweig });
        if (r.status === 409 || r.status === 422) return null;
        const j = await this.gut(r);
        // GitHub braucht nach dem Schreiben einen Moment, bis die Übersicht den neuen Stand zeigt.
        this.etag = ''; this.ruheBis = Date.now() + 8000;
        return j.content.sha;
      });
    },
    async baum() {
      return (await this.gut(await this.ruf(`/git/trees/${this.zweig()}?recursive=1`))).tree;
    },
    async stand() {
      if (Date.now() < this.ruheBis) return Object.fromEntries(SCHLUESSEL.map(k => [k, DOK[k].hash]));
      const r = await this.ruf(`/git/trees/${this.zweig()}?recursive=1`, this.etag ? { headers: { 'If-None-Match': this.etag } } : {});
      if (r.status === 304 && this.letzter) return this.letzter;
      const baum = (await this.gut(r)).tree, s = {};
      for (const k of SCHLUESSEL) s[k] = (baum.find(e => e.path === this.cfg.pfade[k]) || {}).sha || '';
      this.etag = r.headers.get('ETag') || ''; this.letzter = s;
      return s;
    },
    /* Mehrere Dateien in einem Schritt anlegen ({ pfad, b64 }) oder löschen ({ pfad, weg: true }).
       Das ergibt einen einzigen Eintrag in der Versionsgeschichte. schritt(n, von) meldet den Fortschritt. */
    stapel(liste, nachricht, schritt) {
      return this.reihe(async () => {
        const eintraege = [];
        if (liste.some(d => d.weg)) {                       // nur löschen, was es wirklich gibt
          const da = new Set((await this.baum()).map(e => e.path));
          liste = liste.filter(d => !d.weg || da.has(d.pfad));
          if (!liste.length) return;
        }
        let n = 0;
        for (const d of liste) {
          let sha = null;
          for (let versuch = 0; !d.weg; versuch++) {
            try {
              const anfang = Date.now();
              sha = (await this.gut(await this.sende('/git/blobs', 'POST', { content: d.b64, encoding: 'base64' }))).sha;
              const rest = (this.cfg.abstand ?? 700) - (Date.now() - anfang); if (rest > 0) await pause(rest);   // GitHub bremst ab etwa 80 neuen Dateien je Minute
              break;
            } catch (e) { if (!e.warte || versuch > 2) throw e; status(e.message); await pause(e.warte * 1000); }
          }
          eintraege.push({ path: d.pfad, mode: '100644', type: 'blob', sha });
          if (schritt) schritt(++n, liste.length);
        }
        for (let versuch = 0; versuch < 4; versuch++) {
          const kopf = await this.gut(await this.ruf('/branches/' + this.zweig()));
          const baum = await this.gut(await this.sende('/git/trees', 'POST', { base_tree: kopf.commit.commit.tree.sha, tree: eintraege }));
          const commit = await this.gut(await this.sende('/git/commits', 'POST', { message: nachricht, tree: baum.sha, parents: [kopf.commit.sha] }));
          const r = await this.sende('/git/refs/heads/' + this.zweig(), 'PATCH', { sha: commit.sha });
          if (r.ok) { this.etag = ''; this.ruheBis = Date.now() + 8000; return; }
          if (r.status !== 422 && r.status !== 409) throw new Error('GitHub meldet Fehler ' + r.status);
        }
        throw new Error('GitHub hat die Änderung nicht angenommen.');
      });
    },
    /* Eine Bilddatei holen. null, wenn es sie nicht gibt. */
    async bild(pfad) {
      const r = await this.ruf(`/contents/${encodeURI(pfad)}?ref=${this.zweig()}`, { headers: { Accept: 'application/vnd.github.raw+json' } }, true);
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('GitHub meldet Fehler ' + r.status);
      return new Blob([await r.arrayBuffer()], { type: 'image/jpeg' });
    },
  };
  o.lager = lager;
  o.Abgewiesen = Abgewiesen;

  /* Anmeldung: Der Zugangsschlüssel bleibt in diesem Browser gespeichert. */
  let wartet = null;
  /* Das Anmeldeformular steht nur auf der Seite, solange es gebraucht wird. Ein Passwortfeld auf der Seite, auch ein
     verstecktes, ruft bei manchen Browsern (Chrome am iPad) bei jedem Tastendruck die Passwortverwaltung auf und bremst das Tippen. */
  const anmeldeForm = $('anmeldung'), anmeldePlatz = document.createComment('Anmeldung');
  function anmeldungWeg() { if (anmeldeForm.isConnected && anmeldeForm.hidden) anmeldeForm.replaceWith(anmeldePlatz); }
  function anmelden(hinweis) {
    if (wartet) return wartet;
    const form = anmeldeForm, feld = form.querySelector('#schluessel'), fehler = form.querySelector('#anmeldungFehler');
    if (!form.isConnected) anmeldePlatz.replaceWith(form);
    fehler.textContent = hinweis || '';
    form.hidden = false; feld.value = ''; feld.focus();
    wartet = new Promise(fertig => {
      form.onsubmit = e => {
        e.preventDefault();
        const wert = feld.value.replace(/\s+/g, ''); if (!wert) return;
        // Ein GitHub-Schlüssel beginnt mit github_pat_ oder ghp_. Alles andere (etwa ein Passwort) gar nicht erst abschicken.
        if (!lager.cfg.api && !/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(wert)) {
          fehler.textContent = 'Das ist kein GitHub-Zugangsschlüssel. Er beginnt mit github_pat_ und ist etwa 90 Zeichen lang. Dein GitHub-Passwort gilt hier nicht.';
          feld.select(); return;
        }
        localStorage.setItem(MERK, wert);
        form.hidden = true; feld.value = ''; wartet = null; anmeldungWeg(); fertig();
      };
    });
    return wartet;
  }
  o.anmelden = anmelden;

  /* Laden und Speichern */
  let timer = null, speichert = false, lauf = 0, konflikt = null, verlauf = [];
  const offen = () => SCHLUESSEL.some(k => DOK[k].dirty);
  async function ladeDatei(k) {
    const j = await lager.lies(k);
    DOK[k].text = j.text; DOK[k].hash = j.hash; DOK[k].dirty = false;
    if (k === 'daten') o.daten = JSON.parse(j.text);
    if (k === 'bilder') { o.verz = JSON.parse(j.text); o.verz.bilder = o.verz.bilder || {}; o.verz.ordner = o.verz.ordner || []; }
  }
  o.merken = () => {
    verlauf.push(Object.fromEntries(TEXTE.map(k => [k, DOK[k].text])));
    if (verlauf.length > 100) verlauf.shift();
  };
  o.setze = (k, text) => {
    if (DOK[k].text === text) return;
    DOK[k].text = text; DOK[k].dirty = true; plane();
  };
  o.setzeDaten = () => o.setze('daten', JSON.stringify(o.daten, null, 1) + '\n');
  o.setzeBilder = () => o.setze('bilder', JSON.stringify(o.verz, null, 1) + '\n');
  o.zurueck = () => {
    if (o.aktiv && o.aktiv.vorZurueck && o.aktiv.vorZurueck()) return;
    const alt = verlauf.pop();
    if (!alt) return o.melde('Nichts rückgängig zu machen');
    TEXTE.forEach(k => { if (DOK[k].text !== alt[k]) { DOK[k].text = alt[k]; DOK[k].dirty = true; } });
    o.daten = JSON.parse(DOK.daten.text);
    plane(); neu('zurueck');
  };
  function plane() { status('Ungespeichert'); clearTimeout(timer); timer = setTimeout(() => speichere(false), lager.verzug); }
  async function speichere(erzwingen) {
    timer = null;
    if (konflikt && !erzwingen) return;
    if (speichert) return plane();
    speichert = true; lauf++; status('Speichert …');
    try {
      for (const k of SCHLUESSEL) {
        const d = DOK[k]; if (!d.dirty) continue;
        const text = d.text;
        const hash = await lager.schreibe(k, text, d.hash, erzwingen);
        if (hash === null) { speichert = false; return zeigeKonflikt(k); }
        d.hash = hash;
        if (d.text === text) d.dirty = false;
      }
      status(offen() ? 'Ungespeichert' : 'Gespeichert ' + uhr());
    } catch (e) {
      if (e instanceof Abgewiesen) {
        speichert = false; status('Nicht gespeichert', true);
        return void anmelden(e.message).then(() => speichere(erzwingen));
      }
      status(lager.gestoert, true);
      clearTimeout(timer); timer = setTimeout(() => speichere(false), 4000);
    }
    speichert = false;
    if (!konflikt && !timer && offen()) plane();
  }
  function zeigeKonflikt(k) {
    konflikt = k;
    $('konfliktText').textContent = `${DOK[k].name} wurde an anderer Stelle geändert, während du hier gearbeitet hast.`;
    $('konflikt').hidden = false; status('Nicht gespeichert', true);
  }
  async function loeseKonflikt(laden) {
    const k = konflikt; konflikt = null; $('konflikt').hidden = true;
    if (laden) {
      try { await ladeDatei(k); } catch (e) { return status('Laden hat nicht geklappt', true); }
      neu('extern'); status('Neu geladen ' + uhr());
      if (offen()) plane();
    } else speichere(true);
  }
  async function pruefe() {
    if (document.hidden || speichert || konflikt || wartet || o.beschaeftigt) return;
    const vorher = lauf;
    try {
      const s = await lager.stand();
      if (speichert || vorher !== lauf || o.beschaeftigt) return;
      const neue = [];
      for (const k of SCHLUESSEL) if (s[k] && s[k] !== DOK[k].hash && !DOK[k].dirty) { await ladeDatei(k); neue.push(DOK[k].name); }
      if (neue.length) { neu('extern'); o.melde(neue.join(' und ') + ': an anderer Stelle geändert, neu geladen'); }
      if ($('status').classList.contains('schlecht') && !offen()) status('Verbunden');
    } catch (e) {
      if (e instanceof Abgewiesen) return void anmelden(e.message).then(pruefe);
      status(lager.getrennt, true);
    }
  }

  /* Seiten */
  const NAMEN = { zeitleiste: 'Zeitleiste', grundregeln: 'Grundregeln', drehbuch: 'Drehbuch', bilder: 'Bilder' };
  function neu(grund) { if (o.aktiv) o.aktiv.neu(grund); }
  o.neu = neu;
  function route() {
    let [name, ...teile] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
    if (name === 'abriss') name = 'zeitleiste';               // alte Adressen
    const s = o.seiten[name] ? name : 'zeitleiste';
    if (o.aktiv && o.aktiv !== o.seiten[s] && o.aktiv.verlasse) o.aktiv.verlasse();
    o.aktiv = o.seiten[s];
    document.querySelectorAll('[data-reiter]').forEach(a => a.dataset.reiter === s ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    document.title = NAMEN[s] + ' · OBO-Studio';
    if ($('seite').firstChild !== o.aktiv.root) $('seite').replaceChildren(o.aktiv.root);
    $('tools').replaceChildren(o.aktiv.tools);
    o.aktiv.zeige(teile);
  }

  o.start = async () => {
    try {
      await lager.bereit();
      if (!localStorage.getItem(MERK)) await anmelden();
      for (;;) {
        try { status('Lädt …'); await Promise.all(SCHLUESSEL.map(ladeDatei)); break; }
        catch (e) { if (!(e instanceof Abgewiesen)) throw e; await anmelden(e.message); }
      }
    } catch (e) { status('Laden hat nicht geklappt: ' + e.message, true); return; }
    status('Geladen ' + uhr());
    anmeldungWeg();
    const titel = (DOK.abriss.text.match(/^# (.+)$/m) || [])[1];
    if (titel) $('marke').textContent = o.plain(titel);
    $('abmelden').hidden = false;
    $('abmelden').onclick = async () => {
      if (offen() && !await o.frage({ titel: 'Abmelden', text: 'Es gibt ungespeicherte Änderungen. Trotzdem abmelden?', ja: 'Abmelden', gefahr: true })) return;
      localStorage.removeItem(MERK); SCHLUESSEL.forEach(k => { DOK[k].dirty = false; });
      if (o.bild) await o.bild.vergiss();
      location.reload();
    };
    $('undo').onclick = o.zurueck;
    $('konfliktLaden').onclick = () => loeseKonflikt(true);
    $('konfliktBehalten').onclick = () => loeseKonflikt(false);
    document.addEventListener('keydown', e => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key === 'z' && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && !e.target.isContentEditable && !document.querySelector('dialog[open]')) { e.preventDefault(); o.zurueck(); }
    });
    /* Eine Datei, die neben ein Ziel fällt, soll nicht die Seite ersetzen */
    const mitDatei = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    addEventListener('dragover', e => { if (mitDatei(e)) e.preventDefault(); });
    addEventListener('drop', e => { if (mitDatei(e)) e.preventDefault(); });
    addEventListener('hashchange', route);
    addEventListener('beforeunload', e => { if (offen() || o.beschaeftigt) { e.preventDefault(); e.returnValue = ''; } });
    document.addEventListener('visibilitychange', pruefe);
    setInterval(pruefe, lager.takt);
    route();
  };
  return o;
})();
