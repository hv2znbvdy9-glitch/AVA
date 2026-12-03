# AVA – TLS/Bearer-Greeter

Eigenständiges C++17-Beispiel für serverseitiges TLS und ein gemeinsames Bearer-Token. Der Server lauscht ausschließlich auf Loopback. Das Beispiel ist eine Konsolenanwendung und kein Nachweis einer dauerhaft laufenden Installation. Für gegenseitige Zertifikatsprüfung steht das separate Beispiel [`../grpc-secure`](../grpc-secure/README.md) bereit.

## Änderungen

| Bereich | Verhalten dieser Fassung |
| --- | --- |
| Transport | TLS ist verpflichtend; fehlende oder unbrauchbare TLS-Konfiguration führt zum Startfehler. Kein Klartext-Fallback. |
| Netzwerk | Ausschließlich `127.0.0.1`; Standardport `50051`. `AVA_GRPC_PORT=0` erlaubt einen vom Betriebssystem vergebenen lokalen Testport. |
| Authentifizierung | Genau ein `authorization: Bearer …`-Feld. Fehlende, falsche oder doppelte Werte werden abgewiesen. |
| Tokenvergleich | `CRYPTO_memcmp`; bei gleicher Länge unabhängig vom Tokeninhalt. Die Länge wird nicht verborgen. |
| Token-Datei | Maximal 1024 eingelesene Bytes, nach Entfernen abschließender CR/LF 32–256 Zeichen aus einem festgelegten ASCII-Alphabet. |
| TLS-Dateien | Je maximal 64 KiB. Vertrauenswürdige, reguläre Konfigurationsdateien sind erforderlich. |
| RPC | Name: 1–128 Bytes ohne ASCII-Steuerzeichen; Nachrichtenlimit 64 KiB; Metadatenlimit 8 KiB. |
| Ressourcen | gRPC-Quota 64 MiB/32 Threads, maximal 32 Streams pro Verbindung. Diese Werte sind keine globale DoS-Abwehr. |
| Shutdown | Lockfreies Atomic im Signalhandler, Polling im Hauptthread, 5 Sekunden RPC-Schonfrist. |

Der ursprüngliche Server prüft zwar das Token, verschlüsselt aber mit `InsecureServerCredentials()` weder Token noch RPC-Daten. Ein leeres Token führt im Original **nicht** zu einer Authentifizierungsumgehung, sondern zu einer unbrauchbaren Konfiguration, die trotzdem gestartet wird. Das wurde hier zum Startfehler gemacht.

## Voraussetzungen und Build

Benötigt werden ein C++17-Compiler, CMake ab 3.16, OpenSSL mit Entwicklungsdateien, gRPC C++ und Protobuf einschließlich `protoc` und `grpc_cpp_plugin`. Die Abhängigkeiten müssen im gewählten Toolchain-/Paketmanager installiert und für CMake auffindbar sein. Dieses Paket installiert keine Abhängigkeiten und führt keine Downloads aus.

```sh
cmake -S . -B build
cmake --build build --config Release
ctest --test-dir build -C Release --output-on-failure
```

Die Unix-Integrationstests werden automatisch registriert, wenn zusätzlich Python 3 und die OpenSSL-Kommandozeile gefunden werden. Sie erzeugen kurzlebige Testzertifikate und ein zufälliges Testtoken in einem temporären Verzeichnis, verwenden ausschließlich Loopback und beenden die von ihnen gestarteten Prozesse.

Der Workflow [TLS/Bearer gRPC example](../../.github/workflows/grpc-tls-bearer.yml) baut Server und Client unter Ubuntu 24.04. Er setzt `-DAVA_REQUIRE_INTEGRATION_TESTS=ON`: Fehlt eine Voraussetzung, bricht bereits die Konfiguration ab. Der CI-Status ist im jeweiligen Actions-Lauf zu prüfen.

| Testgruppe | Abgedeckte Fälle |
| --- | --- |
| `hardening_unit` | 22 Gruppen für Token, Metadaten, Datei- und Namensgrenzen, Ports und Signal-Flag |
| `tls_bearer_integration` | 17 Prüfungen: fünf kontrollierte Startfehler, gültige und ungültige RPCs, falsches CA-Zertifikat/Hostname, Klartextabwehr und SIGTERM/SIGINT-Shutdown |

Ein Absturz zählt bei den Startfehlern nicht als Erfolg. Erwartet werden Exitcode 1, eine kontrollierte Fehlermeldung und keine Bereitschaftsmeldung. Der Integrationstest hat eine Gesamtlaufzeitgrenze von 90 Sekunden. Die Signaltests unter Windows sind hier nicht als Integrationstest registriert.

Nur die unabhängigen Hilfsfunktionen bauen:

```sh
cmake -S . -B build-unit -DAVA_BUILD_GRPC=OFF
cmake --build build-unit --config Release
ctest --test-dir build-unit -C Release --output-on-failure
```

Ohne CMake können die Hilfsfunktionen auch direkt mit GCC gebaut werden:

```sh
mkdir -p build-local
g++ -std=c++17 -Wall -Wextra -Wpedantic -Werror -O2 -pthread \
  -Isrc src/hardening.cc tests/hardening_test.cc -lcrypto \
  -o build-local/hardening_tests
./build-local/hardening_tests
```

## Konfiguration und Start

| Umgebungsvariable | Inhalt |
| --- | --- |
| `TOKEN_FILE` | Datei mit zufällig erzeugtem, geheimem Token; erforderlich |
| `TLS_CERT_FILE` | PEM-Serverzertifikat einschließlich benötigter Zwischenzertifikate; erforderlich |
| `TLS_KEY_FILE` | Zum Zertifikat passender PEM-Privatschlüssel; erforderlich |
| `AVA_GRPC_PORT` | `0` bis `65535`; Standard `50051` |

Ein Token muss zufällig erzeugt werden; 32 Zeichen Länge allein beweisen keine ausreichende Entropie. Zum Beispiel erzeugt `openssl rand -hex -out TOKEN_DATEI 32` ein Token aus 32 Zufallsbytes. Einen **neuen Dateipfad** verwenden, damit kein bestehendes Token überschrieben wird. Token und Privatschlüssel nur für das Dienstkonto lesbar speichern (unter Unix etwa Dateimodus `0600`; unter Windows entsprechende NTFS-ACLs). Das Programm prüft diese Dateirechte nicht selbst.

Linux/macOS mit bereits vorbereiteten Dateien:

```sh
export TOKEN_FILE=/pfad/zu/token.txt
export TLS_CERT_FILE=/pfad/zu/server.crt
export TLS_KEY_FILE=/pfad/zu/server.key
./build/ava_greeter
```

Windows PowerShell, nach erfolgreichem Windows-Build:

```powershell
$env:TOKEN_FILE = 'C:\AVA-Secrets\token.txt'
$env:TLS_CERT_FILE = 'C:\AVA-Secrets\server.crt'
$env:TLS_KEY_FILE = 'C:\AVA-Secrets\server.key'
.\build\Release\ava_greeter.exe
```

Je nach CMake-Generator liegt die EXE direkt in `build` statt in `build\Release`. Windows-Build und Windows-Signalverhalten wurden hier nicht verifiziert. Das Programm ist eine Konsolenanwendung, kein installierter Windows-Dienst; ein harter Prozessabbruch oder das Schließen des Konsolenfensters garantiert kein geordnetes Shutdown.

Clients müssen das Serverzertifikat über eine vertrauenswürdige CA prüfen und den passenden Zertifikatsnamen verwenden. Für Verbindungen an `127.0.0.1` muss das Zertifikat diese IP als Subject Alternative Name enthalten. Keine Abschaltung der Zertifikats- oder Namensprüfung. `tests/grpc_test_client.cc` enthält absichtlich fehlschlagende Testmodi und ist kein produktiver Client.

## Grenzen und Integration

- TLS authentifiziert hier den Server; das gemeinsame Bearer-Token authentifiziert den Client. Es wird **kein mTLS** bereitgestellt. Alle Tokeninhaber haben dieselbe Berechtigung; Rollen, Ablaufzeiten, Rotation im laufenden Betrieb und ein globales Rate-Limit sind nicht implementiert.
- Die fünf Sekunden sind eine Frist für das Abbrechen ausstehender RPCs. Ein synchroner Anwendungshandler, der nicht zurückkehrt, kann das Prozessende trotzdem verhindern. Der vorhandene Handler führt lediglich eine begrenzte Begrüßungsoperation aus. Künftige lange Handler müssen Abbruch und Deadlines kooperativ beachten.
- Die Dateiprüfung schützt vor leeren/zu großen Dateien, ist aber keine race-resistente Dateisystem-Sandbox. Konfigurationspfade und ihre Verzeichnisse müssen unter eigener Kontrolle liegen.
- Loopback-Bindung verhindert eine direkte externe Erreichbarkeit dieses Listeners. Portweiterleitungen, Tunnel oder Reverse-Proxys müssen separat berücksichtigt werden.
- Das bereits vorhandene AVA-Beispiel `examples/grpc-secure` verwendet mTLS und POSIX-`sigwait`. Beide Beispiele behalten ihr eigenes Authentifizierungsmodell.

## Nachweise und Quellen

Die Workflow-Protokolle enthalten die installierten Paketversionen, das Build-Ergebnis und die einzelnen Testausgaben. Ein erfolgreicher CI-Lauf belegt nur den getesteten Commit auf dem dort verwendeten Runner. Er belegt weder einen Windows-Laptop-Test noch einen dauerhaft betriebenen Server.

- [gRPC: Authentication / TLS](https://grpc.io/docs/guides/auth/)
- [gRPC C++: ServerInterface::Shutdown und Grenzen synchroner Handler](https://grpc.github.io/grpc/cpp/classgrpc_1_1_server_interface.html)
- [OpenSSL: CRYPTO_memcmp](https://docs.openssl.org/3.5/man3/CRYPTO_memcmp/)
- [C++-Standardentwurf: Signalhandler und lockfreie Atomic-Operationen](https://eel.is/c++draft/support.signal)
