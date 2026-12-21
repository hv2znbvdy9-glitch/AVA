#!/usr/bin/env python3
"""Local, dependency-free SSE dashboard for AVA module status."""

import argparse
import json
import queue
import re
import sqlite3
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit


MODULES = (
    {'sn': '01610-0001', 'name': 'AVA'},
    {'sn': '01610-0002', 'name': 'AVE'},
)
MAX_BODY_BYTES = 64 * 1024
MAX_LINKS = 100
SERIAL_NUMBER_RE = re.compile(r'^/api/modules/([A-Za-z0-9-]+)/update$')


def encode_json(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(',', ':'))


class KugelRegistry:
    def __init__(self, database_path):
        self._lock = threading.RLock()
        self._subscribers = set()
        self._connection = sqlite3.connect(database_path, check_same_thread=False)
        self._connection.execute(
            'CREATE TABLE IF NOT EXISTS modules ('
            'sn TEXT PRIMARY KEY, name TEXT NOT NULL, data TEXT NOT NULL, links TEXT NOT NULL)'
        )
        self._connection.executemany(
            'INSERT OR IGNORE INTO modules (sn, name, data, links) VALUES (?, ?, ?, ?)',
            [(module['sn'], module['name'], '{}', '[]') for module in MODULES],
        )
        self._connection.commit()

    def list_modules(self):
        with self._lock:
            rows = self._connection.execute(
                'SELECT sn, name, data, links FROM modules ORDER BY sn'
            ).fetchall()
        return [
            {'sn': sn, 'name': name, 'data': json.loads(data), 'links': json.loads(links)}
            for sn, name, data, links in rows
        ]

    def update(self, serial_number, new_data, link_to=None):
        if not isinstance(new_data, dict):
            raise ValueError('newData must be a JSON object')
        try:
            encoded_data = encode_json(new_data)
            if len(encoded_data.encode('utf-8')) > MAX_BODY_BYTES:
                raise ValueError('newData is too large')
        except (TypeError, ValueError) as error:
            raise ValueError('newData must contain JSON-compatible values') from error
        if link_to is not None and (
            not isinstance(link_to, str) or not link_to or len(link_to) > 256
        ):
            raise ValueError('linkTo must be a non-empty string of at most 256 characters')

        with self._lock:
            row = self._connection.execute(
                'SELECT name, data, links FROM modules WHERE sn = ?', (serial_number,)
            ).fetchone()
            if row is None:
                return None

            name, current_data, current_links = row
            data = json.loads(current_data)
            data.update(new_data)
            links = json.loads(current_links)
            if link_to is not None:
                links = (links + [link_to])[-MAX_LINKS:]
            module = {'sn': serial_number, 'name': name, 'data': data, 'links': links}
            self._connection.execute(
                'UPDATE modules SET data = ?, links = ? WHERE sn = ?',
                (encode_json(data), encode_json(links), serial_number),
            )
            self._connection.commit()
            self._broadcast({'event': 'kugel-changed', 'data': module})
            return module

    def subscribe(self):
        subscriber = queue.Queue(maxsize=32)
        with self._lock:
            self._subscribers.add(subscriber)
            subscriber.put({'event': 'snapshot', 'data': self.list_modules()})
        return subscriber

    def unsubscribe(self, subscriber):
        with self._lock:
            self._subscribers.discard(subscriber)

    def _broadcast(self, event):
        for subscriber in tuple(self._subscribers):
            if subscriber.full():
                try:
                    subscriber.get_nowait()
                except queue.Empty:
                    pass
            try:
                subscriber.put_nowait(event)
            except queue.Full:
                pass

    def close(self):
        with self._lock:
            self._connection.close()


class InterconnectHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, address, registry):
        self.registry = registry
        super().__init__(address, InterconnectRequestHandler)


class InterconnectRequestHandler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/':
            self._send_file(Path(__file__).with_name('index.html'), 'text/html; charset=utf-8')
        elif path == '/api/modules':
            self._send_json(200, self.server.registry.list_modules())
        elif path == '/events':
            self._stream_events()
        else:
            self._send_json(404, {'error': 'not found'})

    def do_POST(self):
        match = SERIAL_NUMBER_RE.fullmatch(urlsplit(self.path).path)
        if match is None:
            self._send_json(404, {'error': 'not found'})
            return
        if self.headers.get_content_type() != 'application/json':
            self._send_json(415, {'error': 'Content-Type must be application/json'})
            return
        try:
            length = int(self.headers.get('Content-Length', ''))
            if length < 0 or length > MAX_BODY_BYTES:
                raise ValueError('request body is too large')
            body = self.rfile.read(length)
            if len(body) != length:
                raise ValueError('incomplete request body')
            payload = json.loads(body.decode('utf-8'), parse_constant=self._reject_constant)
            if not isinstance(payload, dict) or set(payload) - {'newData', 'linkTo'}:
                raise ValueError('body must contain only newData and optional linkTo')
            if 'newData' not in payload:
                raise ValueError('newData is required')
            module = self.server.registry.update(
                match.group(1), payload['newData'], payload.get('linkTo')
            )
        except (UnicodeDecodeError, json.JSONDecodeError, ValueError) as error:
            self._send_json(400, {'error': str(error)})
            return
        if module is None:
            self._send_json(404, {'error': 'unknown module'})
            return
        self._send_json(200, module)

    @staticmethod
    def _reject_constant(value):
        raise ValueError('non-finite numbers are not valid JSON')

    def _stream_events(self):
        subscriber = self.server.registry.subscribe()
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream; charset=utf-8')
        self.send_header('Cache-Control', 'no-cache, no-transform')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Connection', 'close')
        self.end_headers()
        self.close_connection = True
        try:
            while True:
                try:
                    event = subscriber.get(timeout=15)
                    message = 'event: {0}\ndata: {1}\n\n'.format(
                        event['event'], encode_json(event['data'])
                    )
                except queue.Empty:
                    message = ': keep-alive\n\n'
                self.wfile.write(message.encode('utf-8'))
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass
        finally:
            self.server.registry.unsubscribe(subscriber)

    def _send_json(self, status, value):
        body = encode_json(value).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.end_headers()
        self.wfile.write(body)

    def _send_file(self, path, content_type):
        try:
            body = path.read_bytes()
        except OSError:
            self._send_json(500, {'error': 'dashboard unavailable'})
            return
        self.send_response(200)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format_string, *args):
        return


def create_server(port=8765, database_path=None):
    if database_path is None:
        database_path = Path.home() / '.ava' / 'interconnect-live.sqlite3'
    database_path = Path(database_path)
    database_path.parent.mkdir(parents=True, exist_ok=True)
    registry = KugelRegistry(str(database_path))
    try:
        return InterconnectHTTPServer(('127.0.0.1', port), registry)
    except Exception:
        registry.close()
        raise


def main():
    parser = argparse.ArgumentParser(description='Run the local AVA Interconnect Live dashboard.')
    parser.add_argument('--port', type=int, default=8765)
    parser.add_argument(
        '--database',
        type=Path,
        default=Path.home() / '.ava' / 'interconnect-live.sqlite3',
    )
    args = parser.parse_args()
    server = create_server(args.port, args.database)
    print('AVA Interconnect Live: http://127.0.0.1:{0}'.format(server.server_port))
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        server.registry.close()


if __name__ == '__main__':
    main()
