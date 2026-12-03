"""A tiny no-dependency server for Shooting Star Moments.

Run: python3 server.py
It serves the three website files, stores data in SQLite, and sends live updates.
This is a demo server, not a production authentication or hosting setup.
"""
import json
import base64
import binascii
import os
import re
import sqlite3
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent
DB = ROOT / 'sky.sqlite3'
PORT = int(os.environ.get('PORT', '8000'))
changes = threading.Condition()
revision = 0


def connect():
    connection = sqlite3.connect(DB, timeout=10)
    connection.row_factory = sqlite3.Row
    connection.execute('PRAGMA foreign_keys = ON')
    return connection


def setup():
    with connect() as db:
        db.executescript('''
        CREATE TABLE IF NOT EXISTS moments (
          id TEXT PRIMARY KEY, text TEXT NOT NULL, author TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS moment_images (
          moment_id TEXT PRIMARY KEY REFERENCES moments(id),
          mime TEXT NOT NULL, content BLOB NOT NULL
        );
        CREATE TABLE IF NOT EXISTS likes (
          moment_id TEXT NOT NULL REFERENCES moments(id), user_id TEXT NOT NULL,
          PRIMARY KEY(moment_id, user_id)
        );
        CREATE TABLE IF NOT EXISTS reactions (
          moment_id TEXT NOT NULL REFERENCES moments(id), user_id TEXT NOT NULL,
          reaction TEXT NOT NULL,
          PRIMARY KEY(moment_id, user_id)
        );
        CREATE TABLE IF NOT EXISTS comments (
          id TEXT PRIMARY KEY, moment_id TEXT NOT NULL REFERENCES moments(id),
          text TEXT NOT NULL, author TEXT NOT NULL, created_at INTEGER NOT NULL
        );
        ''')
        # Give a fresh installation a few example stars for the demo.
        if db.execute('SELECT COUNT(*) FROM moments').fetchone()[0] == 0:
            now = int(time.time() * 1000)
            examples = [
                ('My friend saved me the last slice of pizza. 🍕', 'Mira'),
                ('I finally solved the bug that had me stuck all morning!', 'Nova'),
                ('A stranger smiled at me on a rainy walk home. ✨', 'Sky'),
            ]
            for i, (text, name) in enumerate(examples):
                db.execute('INSERT INTO moments VALUES (?, ?, ?, ?)',
                           (str(uuid.uuid4()), text, name, now - (3 - i) * 60000))


def notify():
    global revision
    with changes:
        revision += 1
        changes.notify_all()


def moment_dict(db, row, user_id):
    likes = db.execute('SELECT COUNT(*) FROM likes WHERE moment_id = ?', (row['id'],)).fetchone()[0]
    liked = db.execute('SELECT 1 FROM likes WHERE moment_id = ? AND user_id = ?', (row['id'], user_id)).fetchone() is not None
    # Count each reaction and find this browser's selection.
    counts = {r['reaction']: r['total'] for r in db.execute(
        'SELECT reaction, COUNT(*) AS total FROM reactions WHERE moment_id = ? GROUP BY reaction', (row['id'],))}
    selected = db.execute('SELECT reaction FROM reactions WHERE moment_id = ? AND user_id = ?', (row['id'], user_id)).fetchone()
    return {'id': row['id'], 'text': row['text'], 'authorName': row['author'],
            'createdAt': row['created_at'], 'likes': likes, 'liked': liked,
            'reactionCounts': counts, 'myReaction': selected['reaction'] if selected else None}


def valid_id(value):
    return isinstance(value, str) and re.fullmatch(r'[a-f0-9-]{36}', value) is not None


def clean(value, maximum, default=None):
    if not isinstance(value, str):
        raise ValueError('Please enter valid text.')
    value = value.strip()
    if not value and default is not None:
        value = default
    if not value or len(value) > maximum:
        raise ValueError(f'Text must be between 1 and {maximum} characters.')
    return value


def parse_image(data_url):
    # Images are optional. Only accept small JPEG, PNG, or WebP files.
    if not data_url:
        return None
    if not isinstance(data_url, str) or len(data_url) > 2_800_000:
        raise ValueError('Image is too large (maximum 2 MB).')
    match = re.fullmatch(r'data:(image/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)', data_url)
    if not match:
        raise ValueError('Please choose a JPEG, PNG, or WebP image.')
    try:
        content = base64.b64decode(match.group(2), validate=True)
    except (ValueError, binascii.Error):
        raise ValueError('Invalid image data.')
    if not content or len(content) > 2 * 1024 * 1024:
        raise ValueError('Image is too large (maximum 2 MB).')
    mime = match.group(1)
    valid = ((mime == 'image/jpeg' and content.startswith(b'\xff\xd8\xff')) or
             (mime == 'image/png' and content.startswith(b'\x89PNG\r\n\x1a\n')) or
             (mime == 'image/webp' and content.startswith(b'RIFF') and content[8:12] == b'WEBP'))
    if not valid:
        raise ValueError('Image content does not match its file type.')
    return mime, content


class Handler(BaseHTTPRequestHandler):
    def json_response(self, value, code=200):
        body = json.dumps(value, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        params = parse_qs(parsed.query)
        # Only serve the public files. Never expose the SQLite database.
        files = {'/': ('index.html', 'text/html; charset=utf-8'),
                 '/index.html': ('index.html', 'text/html; charset=utf-8'),
                 '/style.css': ('style.css', 'text/css; charset=utf-8'),
                 '/script.js': ('script.js', 'text/javascript; charset=utf-8'),
                 '/qr-lib.js': ('qr-lib.js', 'text/javascript; charset=utf-8')}
        if path in files:
            filename, content_type = files[path]
            body = (ROOT / filename).read_bytes()
            self.send_response(200)
            self.send_header('Content-Type', content_type)
            self.send_header('Cache-Control', 'no-cache')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if path == '/api/events':
            self.events()
            return
        if path == '/api/moments':
            user_id = params.get('user', [''])[0]
            with connect() as db:
                rows = db.execute('SELECT * FROM moments ORDER BY created_at DESC, rowid DESC').fetchall()
                result = [moment_dict(db, row, user_id) for row in rows]
            self.json_response(result)
            return
        if path == '/api/replay':
            try:
                start, end = int(params['start'][0]), int(params['end'][0])
            except (KeyError, ValueError, IndexError):
                self.json_response({'error': 'Invalid day.'}, 400)
                return
            with connect() as db:
                rows = db.execute('SELECT * FROM moments WHERE created_at >= ? AND created_at < ? ORDER BY created_at ASC, rowid ASC', (start, end)).fetchall()
                result = [moment_dict(db, row, '') for row in rows]
            self.json_response(result)
            return
        image_match = re.fullmatch(r'/api/images/([a-f0-9-]{36})', path)
        if image_match:
            with connect() as db:
                image = db.execute('SELECT mime, content FROM moment_images WHERE moment_id = ?', (image_match[1],)).fetchone()
            if not image:
                self.json_response({'error': 'Image not found.'}, 404)
                return
            self.send_response(200)
            self.send_header('Content-Type', image['mime'])
            self.send_header('Content-Length', str(len(image['content'])))
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('Content-Security-Policy', "default-src 'none'; sandbox")
            self.send_header('Cache-Control', 'public, max-age=86400')
            self.end_headers()
            self.wfile.write(image['content'])
            return
        match = re.fullmatch(r'/api/moments/([a-f0-9-]{36})', path)
        if match:
            user_id = params.get('user', [''])[0]
            with connect() as db:
                row = db.execute('SELECT * FROM moments WHERE id = ?', (match[1],)).fetchone()
                if row is None:
                    self.json_response({'error': 'Moment not found.'}, 404)
                    return
                result = moment_dict(db, row, user_id)
                image_exists = db.execute('SELECT 1 FROM moment_images WHERE moment_id = ?', (match[1],)).fetchone()
                result['imageUrl'] = f'/api/images/{match[1]}' if image_exists else None
                comments = db.execute('SELECT text, author, created_at FROM comments WHERE moment_id = ? ORDER BY created_at ASC, rowid ASC', (match[1],)).fetchall()
                result['comments'] = [{'text': c['text'], 'authorName': c['author'], 'createdAt': c['created_at']} for c in comments]
            self.json_response(result)
            return
        self.json_response({'error': 'Not found.'}, 404)

    def events(self):
        # Server-Sent Events keep each viewer up to date without refreshing.
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.send_header('Cache-Control', 'no-cache, no-transform')
        self.send_header('X-Accel-Buffering', 'no')
        self.end_headers()
        try:
            with changes:
                last_seen = revision
            self.wfile.write(b'data: connected\n\n')
            self.wfile.flush()
            while True:
                with changes:
                    changes.wait_for(lambda: revision != last_seen, timeout=20)
                    new_revision = revision
                if last_seen != new_revision:
                    last_seen = new_revision
                    self.wfile.write(b'data: changed\n\n')
                else:
                    self.wfile.write(b': keepalive\n\n')
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass

    def do_POST(self):
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if length <= 0 or length > 3 * 1024 * 1024:
                raise ValueError('Invalid request size.')
            body = json.loads(self.rfile.read(length))
            if not isinstance(body, dict):
                raise ValueError('Invalid request.')
            path = urlparse(self.path).path
            if path == '/api/moments':
                text = clean(body.get('text'), 140)
                name = clean(body.get('authorName', ''), 100, 'Stargazer')
                image = parse_image(body.get('image'))
                moment_id = str(uuid.uuid4())
                with connect() as db:
                    db.execute('INSERT INTO moments VALUES (?, ?, ?, ?)', (moment_id, text, name, int(time.time() * 1000)))
                    if image:
                        db.execute('INSERT INTO moment_images VALUES (?, ?, ?)', (moment_id, image[0], image[1]))
                result = {'id': moment_id}
            else:
                match = re.fullmatch(r'/api/moments/([a-f0-9-]{36})/(like|comments|reactions)', path)
                if not match:
                    self.json_response({'error': 'Not found.'}, 404)
                    return
                moment_id, action = match.groups()
                with connect() as db:
                    # A write lock keeps simultaneous like toggles consistent.
                    db.execute('BEGIN IMMEDIATE')
                    if not db.execute('SELECT 1 FROM moments WHERE id = ?', (moment_id,)).fetchone():
                        self.json_response({'error': 'Moment not found.'}, 404)
                        return
                    if action == 'like':
                        user_id = body.get('userId')
                        if not valid_id(user_id):
                            raise ValueError('Invalid browser ID.')
                        exists = db.execute('SELECT 1 FROM likes WHERE moment_id = ? AND user_id = ?', (moment_id, user_id)).fetchone()
                        if exists:
                            db.execute('DELETE FROM likes WHERE moment_id = ? AND user_id = ?', (moment_id, user_id))
                        else:
                            db.execute('INSERT INTO likes VALUES (?, ?)', (moment_id, user_id))
                    elif action == 'reactions':
                        user_id = body.get('userId')
                        reaction = body.get('reaction')
                        if not valid_id(user_id) or reaction not in ('heart', 'smile', 'sparkle', 'celebrate'):
                            raise ValueError('Invalid reaction.')
                        existing = db.execute('SELECT reaction FROM reactions WHERE moment_id = ? AND user_id = ?', (moment_id, user_id)).fetchone()
                        if existing and existing['reaction'] == reaction:
                            db.execute('DELETE FROM reactions WHERE moment_id = ? AND user_id = ?', (moment_id, user_id))
                        else:
                            # Choosing a different reaction replaces the previous one.
                            db.execute('INSERT INTO reactions VALUES (?, ?, ?) ON CONFLICT(moment_id, user_id) DO UPDATE SET reaction = excluded.reaction', (moment_id, user_id, reaction))
                    else:
                        text = clean(body.get('text'), 280)
                        name = clean(body.get('authorName', ''), 100, 'Stargazer')
                        db.execute('INSERT INTO comments VALUES (?, ?, ?, ?, ?)', (str(uuid.uuid4()), moment_id, text, name, int(time.time() * 1000)))
                result = {'ok': True}
            notify()
            self.json_response(result, 201)
        except (ValueError, json.JSONDecodeError, UnicodeDecodeError) as error:
            self.json_response({'error': str(error)}, 400)
        except sqlite3.Error as error:
            print('Database error:', error, flush=True)
            self.json_response({'error': 'Database error. Please try again.'}, 500)


if __name__ == '__main__':
    setup()
    server = ThreadingHTTPServer(('0.0.0.0', PORT), Handler)
    server.daemon_threads = True
    print(f'Shooting Star Moments is running at http://localhost:{PORT}', flush=True)
    server.serve_forever()
