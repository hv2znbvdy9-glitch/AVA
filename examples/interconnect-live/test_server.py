import http.client
import json
import tempfile
import threading
import unittest
from pathlib import Path

from server import create_server


class InterconnectServerTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        database = Path(self.temp_dir.name) / 'state.sqlite3'
        self.server = create_server(0, database)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.port = self.server.server_port

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.server.registry.close()
        self.thread.join(timeout=2)
        self.temp_dir.cleanup()

    def request(self, method, path, body=None, headers=None):
        connection = http.client.HTTPConnection('127.0.0.1', self.port, timeout=2)
        encoded_body = None if body is None else json.dumps(body)
        connection.request(method, path, body=encoded_body, headers=headers or {})
        response = connection.getresponse()
        payload = response.read()
        result = response.status, response.getheaders(), payload
        connection.close()
        return result

    def post_update(self, serial='01610-0001', body=None, headers=None):
        return self.request(
            'POST',
            '/api/modules/{0}/update'.format(serial),
            body if body is not None else {'newData': {'status': 'ready'}},
            headers if headers is not None else {'Content-Type': 'application/json'},
        )

    def test_dashboard_and_module_list_are_served(self):
        self.assertEqual(self.server.server_address[0], '127.0.0.1')
        status, headers, body = self.request('GET', '/')
        self.assertEqual(status, 200)
        self.assertIn('text/html', dict(headers)['Content-Type'])
        self.assertIn(b'AVA Interconnect Live', body)
        status, _, body = self.request('GET', '/api/modules')
        modules = json.loads(body)
        self.assertEqual(status, 200)
        self.assertEqual([item['sn'] for item in modules], ['01610-0001', '01610-0002'])

    def test_update_merges_data_persists_and_rejects_unknown_modules(self):
        self.post_update(body={'newData': {'status': 'ready'}, 'linkTo': '01610-0002'})
        status, _, body = self.request('GET', '/api/modules')
        modules = {item['sn']: item for item in json.loads(body)}
        self.assertEqual(status, 200)
        self.assertEqual(modules['01610-0001']['data'], {'status': 'ready'})
        self.assertEqual(modules['01610-0001']['links'], ['01610-0002'])

        self.server.shutdown()
        self.server.server_close()
        self.server.registry.close()
        self.thread.join(timeout=2)
        database = Path(self.temp_dir.name) / 'state.sqlite3'
        self.server = create_server(0, database)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.port = self.server.server_port
        status, _, body = self.request('GET', '/api/modules')
        persisted = {item['sn']: item for item in json.loads(body)}
        self.assertEqual(status, 200)
        self.assertEqual(persisted['01610-0001']['data'], {'status': 'ready'})
        status, _, _ = self.post_update(serial='01610-9999')
        self.assertEqual(status, 404)

    def test_invalid_updates_and_unknown_routes_are_rejected(self):
        status, _, _ = self.post_update(body={'newData': [], 'command': 'whoami'})
        self.assertEqual(status, 400)
        status, _, _ = self.post_update(headers={'Content-Type': 'text/plain'})
        self.assertEqual(status, 415)
        status, _, _ = self.request('POST', '/api/modules/01610-0001/execute', {'command': 'whoami'})
        self.assertEqual(status, 404)
        status, _, _ = self.request('GET', '/not-a-route')
        self.assertEqual(status, 404)

    def test_sse_stream_emits_snapshot_and_module_changes(self):
        stream = http.client.HTTPConnection('127.0.0.1', self.port, timeout=3)
        stream.request('GET', '/events')
        response = stream.getresponse()
        self.assertEqual(response.status, 200)
        self.assertEqual(response.getheader('Content-Type'), 'text/event-stream; charset=utf-8')
        self.assertIn(b'event: snapshot', response.readline())
        self.assertTrue(response.readline().startswith(b'data: '))
        self.assertEqual(response.readline().strip(), b'')

        self.post_update(body={'newData': {'status': 'online'}})
        self.assertEqual(response.readline(), b'event: kugel-changed\n')
        payload = json.loads(response.readline()[6:])
        self.assertEqual(payload['sn'], '01610-0001')
        self.assertEqual(payload['data']['status'], 'online')
        stream.close()


if __name__ == '__main__':
    unittest.main()
