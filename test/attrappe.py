#!/usr/bin/env python3
"""Nachgebautes GitHub, nur zum Testen des OBO-Studios auf dem eigenen Rechner.

Aufruf: attrappe.py <Ordner mit dem Studio-Code> <Ordner mit einer Kopie der Inhalte> [Port]

Liefert die Studio-Seite aus und spielt die GitHub-Aufrufe nach, die das Studio braucht.
Gearbeitet wird auf Kopien im Speicher: Die Dateien im Inhaltsordner werden nie geschrieben.
Der Zugangsschlüssel unten gilt nur für diese Attrappe."""
import base64, hashlib, json, os, re, sys, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

CODE, INHALTE = sys.argv[1], sys.argv[2]
PORT = int(sys.argv[3]) if len(sys.argv) > 3 else 4627
SCHLUESSEL = 'test-schluessel-nur-attrappe'
REPO = '/gh/repos/test/OBO'
TYPEN = {'.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript'}
ONLINE = {'besitzer': 'test', 'ablage': 'OBO', 'zweig': 'main', 'takt': 3000, 'verzug': 600, 'abstand': 60,
          'api': 'http://localhost:%d/gh' % PORT,
          'pfade': {'abriss': 'OBO-Abriss.md', 'drehbuch': 'OBO-Drehbuch.md', 'daten': 'studio/daten.json', 'bilder': 'studio/bilder.json'}}

def blobsha(b):
    return hashlib.sha1(b'blob %d\0' % len(b) + b).hexdigest()

INHALT = {}
for wurzel, ordner, dateien in os.walk(INHALTE):
    ordner[:] = [o for o in ordner if o != '.git']
    for d in dateien:
        if d.startswith('.'): continue
        voll = os.path.join(wurzel, d)
        INHALT[os.path.relpath(voll, INHALTE).replace(os.sep, '/')] = open(voll, 'rb').read()
BLOBS, BAEUME, COMMITS, PROTOKOLL = {}, {}, {}, []
ZAEHLER = [0]

def baum_jetzt():
    return {p: blobsha(b) for p, b in INHALT.items()}
def baumsha(baum):
    return hashlib.sha1(json.dumps(sorted(baum.items())).encode()).hexdigest()
def neuer_commit(baum, eltern):
    ZAEHLER[0] += 1
    sha = hashlib.sha1(('%s %s %d' % (baumsha(baum), eltern, ZAEHLER[0])).encode()).hexdigest()
    BAEUME[baumsha(baum)] = dict(baum); COMMITS[sha] = (baumsha(baum), eltern)
    return sha
for b in INHALT.values(): BLOBS[blobsha(b)] = b
KOPF = [neuer_commit(baum_jetzt(), None)]

class H(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def log_message(self, *a): pass
    def aus(self, status, koerper=b'', typ='application/json', kopf=None):
        if not isinstance(koerper, bytes):
            koerper = json.dumps(koerper, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', typ + ('; charset=utf-8' if not typ.startswith('image') else ''))
        self.send_header('Content-Length', str(len(koerper)))
        self.send_header('Cache-Control', 'no-store')
        for k, v in (kopf or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(koerper)
    def koerper(self):
        return json.loads(self.rfile.read(int(self.headers.get('Content-Length') or 0)) or b'{}')
    def darf(self):
        if self.headers.get('Authorization') == 'Bearer ' + SCHLUESSEL:
            return True
        self.aus(401, {'message': 'Bad credentials'})
        return False

    def do_GET(self):
        pfad = self.path.split('?', 1)[0]
        if pfad == '/test/protokoll':
            return self.aus(200, PROTOKOLL)
        if pfad == '/test/dateien':
            return self.aus(200, {p: len(b) for p, b in sorted(INHALT.items())})
        if pfad == '/test/aendern':   # spielt eine Änderung von anderer Stelle
            INHALT['OBO-Abriss.md'] = INHALT['OBO-Abriss.md'].replace(b'Stand 23.12.2026', b'Stand VON ANDERSWO')
            BLOBS[blobsha(INHALT['OBO-Abriss.md'])] = INHALT['OBO-Abriss.md']
            KOPF[0] = neuer_commit(baum_jetzt(), KOPF[0])
            return self.aus(200, {'ok': True})
        if pfad.startswith(REPO + '/'):
            if not self.darf(): return
            rest = pfad[len(REPO):]
            time.sleep(.03)
            m = re.fullmatch(r'/contents/(.+)', rest)
            if m:
                b = INHALT.get(m.group(1))
                if b is None: return self.aus(404, {'message': 'Not Found'})
                if 'raw' in (self.headers.get('Accept') or ''):
                    PROTOKOLL.append('ROH ' + m.group(1))
                    return self.aus(200, b, 'application/vnd.github.raw')
                return self.aus(200, {'content': base64.encodebytes(b).decode(), 'encoding': 'base64', 'sha': blobsha(b)})
            if rest == '/git/trees/main':
                baum = [{'path': p, 'type': 'blob', 'sha': s} for p, s in sorted(baum_jetzt().items())]
                etag = '"%s"' % hashlib.sha1(json.dumps(baum).encode()).hexdigest()
                gleich = self.headers.get('If-None-Match') == etag
                PROTOKOLL.append('BAUM ' + ('304' if gleich else '200'))
                if gleich: return self.aus(304, b'', kopf={'ETag': etag})
                return self.aus(200, {'sha': baumsha(baum_jetzt()), 'tree': baum}, kopf={'ETag': etag})
            if rest == '/branches/main':
                return self.aus(200, {'name': 'main', 'commit': {'sha': KOPF[0], 'commit': {'tree': {'sha': COMMITS[KOPF[0]][0]}}}})
            return self.aus(404, {'message': 'Not Found'})
        if pfad == '/online.json':
            return self.aus(200, ONLINE)
        name = 'index.html' if pfad == '/' else pfad[1:]
        if re.fullmatch(r'[a-z-]+\.(html|css|js)', name) and os.path.isfile(os.path.join(CODE, name)):
            return self.aus(200, open(os.path.join(CODE, name), 'rb').read(), TYPEN[os.path.splitext(name)[1]])
        self.aus(404, {'message': 'Not Found'})

    def do_PUT(self):
        m = re.fullmatch(REPO + r'/contents/(.+)', self.path.split('?', 1)[0])
        if not m: return self.aus(404, {'message': 'Not Found'})
        a = self.koerper()
        if not self.darf(): return
        p = m.group(1)
        if p in INHALT and a.get('sha') != blobsha(INHALT[p]):
            PROTOKOLL.append('PUT %s 409' % p)
            return self.aus(409, {'message': 'does not match'})
        INHALT[p] = base64.b64decode(a['content']); BLOBS[blobsha(INHALT[p])] = INHALT[p]
        KOPF[0] = neuer_commit(baum_jetzt(), KOPF[0])
        PROTOKOLL.append('PUT %s 200 %s | %d Bytes' % (p, a.get('message'), len(INHALT[p])))
        self.aus(200, {'content': {'sha': blobsha(INHALT[p])}})

    def do_POST(self):
        pfad = self.path.split('?', 1)[0]
        a = self.koerper()
        if not pfad.startswith(REPO + '/git/'): return self.aus(404, {'message': 'Not Found'})
        if not self.darf(): return
        art = pfad[len(REPO) + 5:]
        if art == 'blobs':
            b = base64.b64decode(a['content']); BLOBS[blobsha(b)] = b
            PROTOKOLL.append('BLOB %d Bytes' % len(b))
            return self.aus(201, {'sha': blobsha(b)})
        if art == 'trees':
            if a.get('base_tree') not in BAEUME: return self.aus(422, {'message': 'base_tree unbekannt'})
            baum = dict(BAEUME[a['base_tree']])
            for e in a['tree']:
                if e['sha'] is None:
                    if e['path'] not in baum: return self.aus(422, {'message': 'Pfad fehlt: ' + e['path']})
                    del baum[e['path']]
                elif e['sha'] not in BLOBS: return self.aus(422, {'message': 'Blob unbekannt'})
                else: baum[e['path']] = e['sha']
            BAEUME[baumsha(baum)] = baum
            return self.aus(201, {'sha': baumsha(baum)})
        if art == 'commits':
            if a['tree'] not in BAEUME: return self.aus(422, {'message': 'Baum unbekannt'})
            ZAEHLER[0] += 1
            sha = hashlib.sha1(('%s %s %d' % (a['tree'], a['parents'][0], ZAEHLER[0])).encode()).hexdigest()
            COMMITS[sha] = (a['tree'], a['parents'][0])
            PROTOKOLL.append('COMMIT ' + a.get('message', ''))
            return self.aus(201, {'sha': sha})
        self.aus(404, {'message': 'Not Found'})

    def do_PATCH(self):
        a = self.koerper()
        if self.path.split('?', 1)[0] != REPO + '/git/refs/heads/main': return self.aus(404, {'message': 'Not Found'})
        if not self.darf(): return
        c = COMMITS.get(a.get('sha'))
        if not c or c[1] != KOPF[0]:
            PROTOKOLL.append('REF 422')
            return self.aus(422, {'message': 'Update is not a fast forward'})
        baum = BAEUME[c[0]]
        for p in list(INHALT):
            if p not in baum: del INHALT[p]
        for p, s in baum.items(): INHALT[p] = BLOBS[s]
        KOPF[0] = a['sha']
        PROTOKOLL.append('REF 200 | %d Dateien' % len(INHALT))
        self.aus(200, {'object': {'sha': KOPF[0]}})

ThreadingHTTPServer(('127.0.0.1', PORT), H).serve_forever()
