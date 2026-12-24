'use strict';
/* OBO-Studio, Grundregeln und Drehbuch: lesen in Unterseiten, Absatz für Absatz bearbeiten.
   Quelle sind OBO-Abriss.md und OBO-Drehbuch.md. Bearbeitet wird immer der Rohtext eines Absatzes.
   Bilder hängen als Marke ![](bild:kennung) am Absatz: in der letzten Zeile oder in einer eigenen Zeile darunter.
   Ein Absatz nur aus Marken ist eine Bildreihe im Text. */
(() => {
  const { esc, inline } = OBO;
  const INFOTEIL = '\n---\n\n## Neu in Fassung';
  const slug = OBO.slug;
  const nurMarken = l => OBO.bilderIn(l).length > 0 && !OBO.ohneBilder(l).trim();
  const woerter = zeilen => OBO.ohneBilder(zeilen.join(' ')).split(/\s+/).filter(w => /[A-Za-zÄÖÜäöüß0-9]/.test(w)).length;

  /* Dokument in Unterseiten teilen: der Teil vor der ersten Überschrift, dann je Überschrift 2 eine Seite */
  function gliedere(key) {
    const z = OBO.DOK[key].text.split('\n'), teile = [];
    let a = 0, titel = key === 'abriss' ? 'Überblick' : 'Titelseite', id = key === 'abriss' ? 'ueberblick' : 'titel';
    z.forEach((l, i) => {
      const h = l.match(/^## (.+?)\s*$/); if (!h) return;
      teile.push({ id, titel, a, b: i });
      const nr = key === 'drehbuch' && h[1].match(/^(\d+)\./);
      a = i; titel = h[1]; id = nr ? nr[1] : slug(h[1]);
    });
    teile.push({ id, titel, a, b: z.length });
    // Die Handlung („## Abriss“) steht in der Zeitachse, die Notizen „Neu in Fassung …“ bleiben nur in der Datei.
    return { z, teile: key === 'abriss' ? teile.filter(t => t.id !== 'abriss' && !t.id.startsWith('neu-in-fassung')) : teile };
  }
  /* Absätze: Überschrift, Linie, Listenpunkt, Tabelle, Textabsatz. Jeder kennt seine Zeilen in der Datei. */
  function einheiten(z, a, b) {
    const aus = []; let i = a;
    const istText = l => l.trim() && l.trim() !== '---' && !/^(#{1,3} |- |\|)/.test(l);
    while (i < b) {
      const l = z[i];
      if (!l.trim()) i++;
      else if (/^#{1,3} /.test(l)) aus.push({ typ: 'h', a: i, b: ++i });
      else if (l.trim() === '---') aus.push({ typ: 'hr', a: i, b: ++i });
      else if (l.startsWith('- ')) aus.push({ typ: 'li', a: i, b: ++i });
      else if (l.startsWith('|')) { const s = i; while (i < b && z[i].startsWith('|')) i++; aus.push({ typ: 'tab', a: s, b: i }); }
      else { const s = i; while (i < b && istText(z[i])) i++; aus.push({ typ: 'p', a: s, b: i }); }
    }
    return aus;
  }

  /* Drehbuch: eine Zeile ist Ort, Zwischentitel, Dialog oder Handlung */
  function dbZeile(l, farbe) {
    const t = l.trimEnd();
    let d = t.match(/^\*\*([^*]+?)\*\*\s*\(([^)]*)\)\s*\*\*:\*\*\s*(.*)$/);
    if (!d) { const e = t.match(/^\*\*([^*]+?):\*\*\s*(.*)$/); if (e) d = [0, e[1], '', e[2]]; }
    if (d) {
      const f = farbe(d[1]);
      return { typ: 'dialog', html: `<p class="dialog"><b class="wer">${f ? `<i style="background:${f}"></i>` : ''}${esc(d[1])}</b><span class="rede">${d[2] ? `<i class="regie">(${esc(d[2])})</i> ` : ''}${inline(d[3]).replace(/(“\s*)\(([^()]+)\)(\s*„)/g, '$1<i class="regie">($2)</i>$3')}</span></p>` };
    }
    if (/^\*\*[^*]+\*\*$/.test(t)) return { typ: 'zt', html: `<p class="zt">${esc(t.slice(2, -2))}</p>` };
    /* Szenenkopf: Großbuchstaben bis zum Doppelpunkt, nach Komma oder Punkt darf ein Zusatz in Kleinschrift folgen
       („DER BOTE, Zwischenbild:“). Der Zusatz wird leichter gesetzt. */
    if (/^[^a-zäöüß,.]{4,}([,.] .*)?:$/.test(t) && /[A-ZÄÖÜ]/.test(t)) {
      const w = t.slice(0, -1).split(' '), i = w.findIndex(x => /[a-zäöüß]/.test(x));
      const kopf = (i < 0 ? w : w.slice(0, i)).join(' ').replace(/[,.]$/, ''), zusatz = i < 0 ? '' : w.slice(i).join(' ');
      return { typ: 'ort', html: `<p class="ort">${esc(kopf)}${zusatz ? `<span>${esc(zusatz)}</span>` : ''}</p>` };
    }
    return { typ: 'text', html: inline(t) };
  }
  function dbAbsatz(zeilen, farbe) {
    let h = '', lauf = [];
    const leere = () => { if (lauf.length) { h += `<p class="hand">${lauf.join('<br>')}</p>`; lauf = []; } };
    zeilen.forEach(l => { const x = dbZeile(OBO.ohneBilder(l), farbe); if (x.typ === 'text') lauf.push(x.html); else { leere(); h += x.html; } });
    leere();
    return h;
  }

  /* key: welche Datei (abriss oder drehbuch). seite: Name des Reiters und der Adresse. */
  function baue(key, seite) {
    const root = document.createElement('div');
    root.className = 'tx tx-' + key;
    root.innerHTML = `<nav class="seitenliste" aria-label="Unterseiten"></nav><div class="lesen"><article class="blatt"></article></div><aside class="neben" hidden></aside>`;
    const liste = root.querySelector('.seitenliste'), lesen = root.querySelector('.lesen'), blatt = root.querySelector('.blatt'), neben = root.querySelector('.neben');
    const tools = document.createElement('div');
    tools.className = 'toolreihe';
    tools.innerHTML = `<div class="seg" role="group" aria-label="Modus"><button data-modus="lesen" aria-pressed="true">Lesen</button><button data-modus="bearbeiten" aria-pressed="false">Bearbeiten</button></div>
      <button data-bilder aria-pressed="true" title="Bilder neben dem Text zeigen oder verbergen">Bilder</button>
      <button data-kopie>Für Google Docs kopieren</button>`;
    const name = key === 'abriss' ? 'Abriss' : 'Drehbuch';
    let teilId = null, bearbeiten = false, G = null, E = [], ed = null, danach = null, bilderAn = true;
    try { bilderAn = localStorage.getItem('obo-textbilder') !== '0'; } catch (e) {}
    tools.querySelector('[data-bilder]').setAttribute('aria-pressed', bilderAn);

    function farbeFuer() {
      const str = (OBO.daten.straenge || []).filter(s => s.muster).map(s => ({ re: new RegExp(s.muster, 'i'), farbe: s.farbe }));
      const merk = {};
      return wer => wer in merk ? merk[wer] : (merk[wer] = (str.find(s => s.re.test(wer)) || {}).farbe || '');
    }

    function zeichne(obenAn) {
      G = gliedere(key);
      const alles = teilId === 'alles' && key === 'drehbuch';
      let teil = G.teile.find(t => t.id === teilId);
      if (!teil && !alles) { teil = G.teile[key === 'drehbuch' && G.teile.length > 1 ? 1 : 0]; teilId = teil.id; }
      try { localStorage.setItem('obo-studio-' + key, teilId); } catch (e) {}

      /* Unterseiten */
      liste.innerHTML = G.teile.map(t =>
        `<a href="#/${seite}/${t.id}" ${t.id === teilId ? 'aria-current="page"' : ''}><span>${esc(t.titel)}</span>${key === 'drehbuch' && t.id !== 'titel' ? `<span class="w">${woerter(G.z.slice(t.a + 1, t.b))}</span>` : ''}</a>`).join('') +
        (key === 'drehbuch' ? `<a class="alles" href="#/drehbuch/alles" ${alles ? 'aria-current="page"' : ''}><span>Ganzes Drehbuch</span><span class="w">${woerter(G.z)}</span></a>` : '');

      /* Inhalt */
      const a = alles ? 0 : teil.a, b = alles ? G.z.length : teil.b;
      E = einheiten(G.z, a, b);
      const farbe = farbeFuer();
      let h = '', inListe = false;
      const plus = bearbeiten && bilderAn ? '<button class="plusbild" data-bildplus title="Bild an diese Stelle hängen">Bild</button>' : '';
      E.forEach((u, i) => {
        const roh = G.z.slice(u.a, u.b), l = roh[0];
        if (u.typ === 'li' && !inListe) { h += '<ul>'; inListe = true; }
        if (u.typ !== 'li' && inListe) { h += '</ul>'; inListe = false; }
        const e = `data-e="${i}"`;
        /* Bilder dieses Absatzes: neben dem Text, wenn Platz ist, sonst darunter */
        const ids = bilderAn && (u.typ === 'li' || u.typ === 'p') ? roh.flatMap(OBO.bilderIn) : [];
        const schiene = ids.length ? `<div class="schiene">${ids.map((id, j) => `<button class="sb" data-bildnr="${j}" aria-label="Bild ansehen">${OBO.bild.html(id)}</button>`).join('')}${plus}</div>` : plus;
        const mit = ids.length ? 'mitbild' : '';
        if (u.typ === 'h') { const st = l.match(/^#+/)[0].length; h += `<h${st} ${e}>${inline(l.slice(st + 1))}${plus}</h${st}>`; }
        else if (u.typ === 'hr') h += alles ? '<hr>' : '';
        else if (u.typ === 'li') {
          const ms = /^- ◆/.test(l);
          h += `<li ${e} class="${ms ? 'ms' : ''} ${mit}">${ms ? '<span class="raute" aria-label="Schlüsselszene">◆</span>' : ''}<div class="lt">${inline(l.slice(2).replace(/^◆\s*/, ''))}</div>${schiene}</li>`;
        } else if (u.typ === 'p' && roh.every(nurMarken)) {
          h += bilderAn ? `<div class="${key === 'drehbuch' ? 'abs' : 'absatz'} nurbild" ${e}>${schiene}</div>` : '';
        } else if (u.typ === 'tab') {
          const zellen = x => x.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
          h += `<div class="tabelle" ${e}><table><thead><tr>${zellen(l).map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>` +
            roh.slice(2).map((r, j) => {            // Bilder einer Tabellenzeile stehen unter dem ersten Eintrag (bei den Figuren: unter dem Namen)
              const zi = bilderAn ? OBO.bilderIn(r) : [];
              const zs = zi.length ? `<div class="schiene">${zi.map((id, n) => `<button class="sb" data-bildnr="${n}" aria-label="Bild ansehen">${OBO.bild.html(id)}</button>`).join('')}${plus}</div>` : plus;
              return `<tr data-zeile="${j + 2}">${zellen(r).map((c, ci) => `<td>${inline(c)}${ci ? '' : zs}</td>`).join('')}</tr>`;
            }).join('') + '</tbody></table></div>';
        } else {
          const text = roh.filter(x => !nurMarken(x));
          if (key === 'drehbuch') h += `<div class="abs ${mit}" ${e}><div class="at">${dbAbsatz(text, farbe)}</div>${schiene}</div>`;
          else h += `<div class="absatz ${mit}" ${e}><p>${text.map(x => inline(x.trimEnd())).join('<br>')}</p>${schiene}</div>`;
        }
      });
      if (inListe) h += '</ul>';
      if (bearbeiten) h += '<button class="neu" data-anfuegen>Absatz anfügen</button>';
      if (!alles) {
        const i = G.teile.indexOf(teil), v = G.teile[i - 1], n = G.teile[i + 1];
        h += `<nav class="weiter" aria-label="Blättern">${v ? `<a href="#/${seite}/${v.id}"><small>Zurück</small>${esc(v.titel)}</a>` : '<span></span>'}${n ? `<a class="vor" href="#/${seite}/${n.id}"><small>Weiter</small>${esc(n.titel)}</a>` : ''}</nav>`;
      }
      blatt.innerHTML = h;
      root.classList.toggle('bearbeiten', bearbeiten);
      root.classList.toggle('mitbildern', bilderAn);
      ed = null;

      /* Drehbuch: daneben die Bausteine des Kapitels aus dem Abriss */
      const nr = key === 'drehbuch' && /^\d+$/.test(teilId) ? +teilId : 0;
      const k = nr && OBO.seiten.zeitleiste.kapitel().find(x => x.nr === nr);
      const daumen = x => bilderAn && x.bilder.length ? `<button class="sb" data-nebenbild="${x.bilder.join(',')}" aria-label="Bild ansehen">${OBO.bild.html(x.bilder[0])}</button>` : '';
      neben.hidden = !k; root.classList.toggle('mitneben', !!k);
      if (k) neben.innerHTML = `<h2>In der Zeitleiste</h2>${daumen(k)}<p class="notiz">${inline(k.kurz)}</p><ol>` +
        k.karten.filter(c => c.titel).map(c => `<li class="${c.ms ? 'ms' : ''}">${daumen(c)}<b>${esc(c.titel)}</b>${esc(c.kurz)}</li>`).join('') +
        `</ol><p class="quer"><a href="#/zeitleiste/kap/${nr}">In der Zeitleiste zeigen</a></p>`;

      if (obenAn) lesen.scrollTop = 0;
    }

    /* Bearbeiten: ein Absatz wird zum Textfeld mit seinem Rohtext */
    function oeffne(u, el, neu) {
      if (ed) return;
      const orig = G.z.slice(u.a, u.b);
      const box = document.createElement('div');
      box.className = 'ed';
      box.innerHTML = `<textarea spellcheck="true" lang="de" autocomplete="off" aria-label="Absatz bearbeiten"></textarea>
        <div class="edleiste"><span class="tipp">${key === 'drehbuch' ? '**NAME:** „Text“ ist Dialog · ORT: in Großbuchstaben · Leerzeile trennt Absätze' : '- Punkt · ◆ Schlüsselszene · **fett** · eine Zeile je Punkt'}${orig.some(x => OBO.bilderIn(x).length) ? ' · ![](bild:…) steht für ein Bild' : ''}</span>
        <button data-ed="x">Abbrechen</button>${neu ? '' : '<button class="gefahr" data-ed="weg">Löschen</button>'}<button class="haupt" data-ed="ok">Fertig</button></div>`;
      const ta = box.querySelector('textarea');
      ta.value = orig.join('\n');
      /* Höhe des Felds. Beim Tippen nur wachsen lassen, das ist billig. Kleiner wird es erst in der Tipp-Pause:
         Dafür muss die ganze Seite neu vermessen werden, und das bremst auf langen Seiten jeden Tastendruck. */
      const passe = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 4 + 'px'; };
      let hochT = 0;
      const hoch = () => {
        if (ta.scrollHeight > ta.clientHeight) ta.style.height = ta.scrollHeight + 4 + 'px';
        clearTimeout(hochT); hochT = setTimeout(() => { if (ed && ed.ta === ta) passe(); }, 350);
      };
      ed = { a: u.a, b: u.b, orig, ta, neu, typ: u.typ };
      if (el.tagName === 'LI') { const li = document.createElement('li'); li.className = 'edli'; li.appendChild(box); el.replaceWith(li); } else el.replaceWith(box);
      passe(); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
      ta.addEventListener('input', hoch);
      /* Bild aus der Zwischenablage: hochladen und als Marke ans Ende setzen */
      ta.addEventListener('paste', async e => {
        const dateien = [...(e.clipboardData ? e.clipboardData.files : [])].filter(OBO.bild.istBild); if (!dateien.length) return;
        e.preventDefault();
        const ids = await OBO.bild.nimm(dateien); if (!ids.length || !ed || ed.ta !== ta) return;
        const marken = ids.map(OBO.bildMarke).join(' ');
        ta.value = ta.value.replace(/\s+$/, '') + (u.typ === 'li' || !ta.value.trim() ? ' ' : '\n') + marken; hoch();
      });
      ta.addEventListener('keydown', e => {
        if (e.key === 'Escape') { e.preventDefault(); schliesse(false); }
        else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); schliesse(true); }
      });
      ta.addEventListener('blur', () => { if (document.hasFocus()) setTimeout(() => { if (ed && ed.ta === ta) schliesse(true); }, 0); });
      box.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
      box.addEventListener('click', e => {
        const k = e.target.closest('[data-ed]'); if (!k) return;
        if (k.dataset.ed === 'weg') ta.value = '';
        schliesse(k.dataset.ed !== 'x');
      });
    }
    /* Wo steht der Absatz jetzt? Die Datei kann sich seit dem Öffnen geändert haben. */
    function findeOrt(z) {
      const passt = i => ed.orig.every((l, j) => z[i + j] === l);
      if (ed.neu || passt(ed.a)) return ed.a;
      for (let d = 1; d < z.length; d++) { if (ed.a - d >= 0 && passt(ed.a - d)) return ed.a - d; if (ed.a + d < z.length && passt(ed.a + d)) return ed.a + d; }
      return -1;
    }
    function schliesse(uebernehmen) {
      if (!ed) return true;
      const e = ed;
      let neu = e.ta.value.replace(/\r/g, '').split('\n').map(l => l.replace(/\u00a0/g, ' '));
      while (neu.length && !neu[0].trim()) neu.shift();
      while (neu.length && !neu[neu.length - 1].trim()) neu.pop();
      if (!uebernehmen || neu.join('\n') === e.orig.join('\n')) { ed = null; zeichne(); return true; }
      const z = OBO.DOK[key].text.split('\n'), ort = findeOrt(z);
      if (ort < 0) { OBO.melde('Dieser Absatz wurde inzwischen außerhalb geändert. Kopiere deinen Text und brich ab.'); return false; }
      let laenge = e.orig.length;
      if (e.neu) { if (neu.length && e.typ !== 'li') neu = ['', ...neu]; }
      else if (!neu.length && z[ort - 1] === '' && (z[ort + laenge] === '' || ort + laenge >= z.length)) laenge++;   // Leerzeile mit weg
      OBO.merken();
      z.splice(ort, laenge, ...neu);
      OBO.setze(key, z.join('\n'));
      if (danach && danach.a >= e.b) danach.a += neu.length - laenge;
      ed = null; zeichne();
      return true;
    }

    /* Bilder an einen Absatz hängen und wieder abnehmen. Der Absatz wird über seine Zeilen wiedergefunden,
       denn bis ein Bild hochgeladen ist, kann sich die Datei geändert haben. */
    const ankerVon = (u, zeile) => ({ a: u.a, zeilen: G.z.slice(u.a, u.b), typ: u.typ, zeile });
    const bilderAn_ = anker => anker.typ === 'tab' ? OBO.bilderIn(anker.zeilen[anker.zeile]) : anker.zeilen.flatMap(OBO.bilderIn);
    function suche(z, a, zeilen) {
      const passt = i => zeilen.every((l, j) => z[i + j] === l);
      if (passt(a)) return a;
      for (let d = 1; d < z.length; d++) { if (a - d >= 0 && passt(a - d)) return a - d; if (a + d < z.length && passt(a + d)) return a + d; }
      return -1;
    }
    function tausche(anker, wandle) {
      if (ed && !schliesse(true)) return false;
      const z = OBO.DOK[key].text.split('\n'), ort = suche(z, anker.a, anker.zeilen);
      if (ort < 0) return false;
      const [laenge, neu] = wandle(z, ort);
      OBO.merken(); z.splice(ort, laenge, ...neu); OBO.setze(key, z.join('\n')); zeichne();
      return true;
    }
    function haenge(anker, ids) {
      if (!ids.length) return;
      const marken = ids.map(OBO.bildMarke).join(' '), n = anker.zeilen.length;
      const ok = tausche(anker, (z, ort) => {
        const alt = z.slice(ort, ort + n), letzte = alt[n - 1];
        if (anker.typ === 'tab') {                            // ans Ende des ersten Eintrags der Tabellenzeile
          const teile = alt[anker.zeile].split('|');
          teile[1] = ' ' + (teile[1].trim() + ' ' + marken).trim() + ' ';
          alt[anker.zeile] = teile.join('|');
          return [n, alt];
        }
        if (anker.typ === 'h') {                              // unter die Überschrift, als eigene Bildreihe
          if (z[ort + 1] === '' && z[ort + 2] !== undefined && nurMarken(z[ort + 2])) return [n + 2, [...alt, '', z[ort + 2] + ' ' + marken]];
          return [n, [...alt, '', marken, ...(z[ort + n] !== undefined && z[ort + n] !== '' ? [''] : [])]];
        }
        if (anker.typ === 'li' || nurMarken(letzte)) return [n, [...alt.slice(0, -1), letzte + ' ' + marken]];
        return [n, [...alt, marken]];
      });
      if (!ok) OBO.melde('Die Stelle gibt es nicht mehr. Die Bilder liegen in der Bibliothek unter „Ohne Platz“.', 6000);
    }
    function nimmAb(anker, id) {
      tausche(anker, (z, ort) => {
        const n = anker.zeilen.length;
        if (anker.typ === 'tab') return [n, anker.zeilen.map((l, i) => i === anker.zeile ? OBO.bild.streiche(l, [id]) : l)];
        const rest = OBO.bild.streiche(anker.zeilen.join('\n'), [id]);
        const neu = rest === '' ? [] : rest.split('\n');
        return [!neu.length && z[ort - 1] === '' && (z[ort + n] === '' || ort + n >= z.length) ? n + 1 : n, neu];
      });
    }
    let fallEl = null;
    const zeigeFall = el => { if (fallEl !== el) { if (fallEl) fallEl.classList.remove('faellt'); fallEl = el; if (el) el.classList.add('faellt'); } };
    const fallZiel = e => { const el = e.target.closest('tr[data-zeile], [data-e]'); return el && bilderAn && (el.tagName === 'TR' || E[+el.dataset.e].typ !== 'tab') ? el : null; };
    const ankerAus = el => el.tagName === 'TR' ? ankerVon(E[+el.closest('[data-e]').dataset.e], +el.dataset.zeile) : ankerVon(E[+el.dataset.e]);
    blatt.addEventListener('dragover', e => {
      if (!OBO.bild.mitDateien(e)) return;
      const el = fallZiel(e); zeigeFall(el);
      if (el) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }
    });
    blatt.addEventListener('dragleave', e => { if (!blatt.contains(e.relatedTarget)) zeigeFall(null); });
    blatt.addEventListener('drop', async e => {
      const el = OBO.bild.mitDateien(e) && fallZiel(e), dateien = [...e.dataTransfer.files];
      zeigeFall(null);
      if (!el || !dateien.length) return;
      e.preventDefault(); e.stopPropagation();
      const anker = ankerAus(el);
      haenge(anker, await OBO.bild.nimm(dateien));
    });
    root.addEventListener('click', e => {
      const z = s => e.target.closest(s); let el;
      if ((el = z('[data-nebenbild]'))) return OBO.bild.gross(el.dataset.nebenbild.split(','));
      const einheit = z('[data-e]'); if (!einheit || !(z('[data-bildplus]') || z('[data-bildnr]'))) return;
      e.stopPropagation(); e.preventDefault();
      const anker = ankerAus(z('tr[data-zeile]') || einheit);
      if (z('[data-bildplus]')) return void OBO.bild.hinzu().then(ids => haenge(anker, ids));
      el = z('[data-bildnr]');
      OBO.bild.gross(bilderAn_(anker), +el.dataset.bildnr, { entferne: id => nimmAb(anker, id) });
    }, true);

    blatt.addEventListener('mousedown', e => {
      danach = null;
      if (e.target.closest('.sb, .plusbild')) return e.preventDefault();      // der offene Absatz behält den Fokus, bis der Klick ankommt
      const el = e.target.closest('[data-e]');
      if (bearbeiten && ed && el) danach = { a: E[+el.dataset.e].a };
    });
    blatt.addEventListener('click', e => {
      if (!bearbeiten || e.target.closest('.ed')) return;
      if (e.target.closest('[data-anfuegen]')) {
        const letzte = E.filter(u => u.typ !== 'hr').pop();
        const ort = letzte ? letzte.b : G.z.length;
        const platz = document.createElement('div'); e.target.closest('[data-anfuegen]').before(platz);
        return oeffne({ a: ort, b: ort, typ: letzte && letzte.typ === 'li' ? 'li' : 'p' }, platz, true);
      }
      if (e.target.closest('a')) return;
      const el = e.target.closest('[data-e]');
      if (el && el.isConnected && !ed && !danach) { e.preventDefault(); oeffne(E[+el.dataset.e], el, false); }
    });
    /* War beim Klick ein anderer Absatz offen, ist er jetzt gespeichert und die Seite neu gezeichnet.
       Der angeklickte Absatz wird über seine Zeile in der Datei wiedergefunden und geöffnet. */
    blatt.addEventListener('mouseup', () => {
      if (!danach) return;
      setTimeout(() => {
        const ziel = danach; danach = null;
        if (!ziel || !bearbeiten || ed) return;
        const i = E.findIndex(u => u.a === ziel.a), el = i >= 0 && blatt.querySelector(`[data-e="${i}"]`);
        if (el) oeffne(E[i], el, false);
      }, 0);
    });

    tools.addEventListener('click', async e => {
      const mo = e.target.closest('[data-modus]'), bi = e.target.closest('[data-bilder]');
      if (bi) {
        if (!schliesse(true)) return;
        bilderAn = !bilderAn; bi.setAttribute('aria-pressed', bilderAn);
        try { localStorage.setItem('obo-textbilder', bilderAn ? '1' : '0'); } catch (e2) {}
        zeichne();
      } else if (mo) {
        if (!schliesse(true)) return;
        bearbeiten = mo.dataset.modus === 'bearbeiten';
        tools.querySelectorAll('[data-modus]').forEach(b => b.setAttribute('aria-pressed', (b.dataset.modus === 'bearbeiten') === bearbeiten));
        zeichne();
        if (bearbeiten) OBO.melde('Klick auf einen Absatz, um ihn zu ändern. Jede Änderung steht sofort in der Datei.');
      } else if (e.target.closest('[data-kopie]')) {
        if (!schliesse(true)) return;
        const md = key === 'abriss' ? OBO.DOK.abriss.text.split(INFOTEIL)[0] : OBO.DOK.drehbuch.text;
        const ok = await OBO.kopiere(OBO.mdZuHtml(md), OBO.ohneBilder(md));
        OBO.melde(ok ? `${name} kopiert. In Google Docs mit Cmd+V einfügen.` : 'Kopieren hat nicht geklappt.');
      }
    });
    addEventListener('pagehide', () => schliesse(true));

    OBO.seiten[seite] = {
      root, tools,
      zeige(teile) {
        if (ed && !schliesse(true)) return;
        let ziel = teile[0];
        if (!ziel) { try { ziel = localStorage.getItem('obo-studio-' + key); } catch (e) {} }
        const wechsel = ziel !== teilId;
        teilId = ziel || null;
        zeichne(wechsel);
      },
      neu() { if (ed && ed.ta.value !== ed.orig.join('\n')) return; ed = null; zeichne(); },
      verlasse() {      // beim Verlassen zurück auf Lesen, damit später nichts versehentlich geändert wird
        schliesse(true); bearbeiten = false;
        tools.querySelectorAll('[data-modus]').forEach(b => b.setAttribute('aria-pressed', b.dataset.modus === 'lesen'));
      },
      vorZurueck() { return false; },
    };
  }

  baue('abriss', 'grundregeln');     // Überblick, Kern, Grundregeln, Figuren aus OBO-Abriss.md
  baue('drehbuch', 'drehbuch');
})();
