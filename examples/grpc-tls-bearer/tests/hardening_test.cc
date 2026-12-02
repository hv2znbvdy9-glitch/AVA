#include "hardening.h"

#include <csignal>
#include <filesystem>
#include <fstream>
#include <functional>
#include <iostream>
#include <random>
#include <stdexcept>
#include <string>
#include <thread>

namespace {
int passed = 0;
void Check(bool ok) {
  if (!ok) throw std::runtime_error("check failed");
}
void Reject(const std::function<void()>& action) {
  bool rejected = false;
  try { action(); } catch (const std::exception&) { rejected = true; }
  Check(rejected);
}
void Test(const char* name, const std::function<void()>& action) {
  action();
  ++passed;
  std::cout << "PASS " << name << '\n';
}
struct Fixture {
  std::filesystem::path dir;
  Fixture() : dir(std::filesystem::temp_directory_path() /
                    ("ava-grpc-unit-" + std::to_string(std::random_device{}()))) {
    if (!std::filesystem::create_directory(dir)) {
      throw std::runtime_error("Could not create unique fixture directory");
    }
  }
  ~Fixture() {
    std::error_code ignored;
    std::filesystem::remove_all(dir, ignored);
  }
  std::string Write(const char* name, const std::string& value) {
    auto path = dir / name;
    std::ofstream out(path, std::ios::binary);
    out.write(value.data(), static_cast<std::streamsize>(value.size()));
    out.close();
    if (!out) throw std::runtime_error("Fixture write failed");
    return path.string();
  }
};
}

int main() {
  try {
    const std::string token(64, 'a');  // Synthetic test data, never a deployment key.
    Test("token accepts supported printable alphabet", [&] {
      Check(ava::ValidateToken("ABCxyz012-._~+/=" + token) == "ABCxyz012-._~+/=" + token);
    });
    Test("token removes trailing CR/LF", [&] {
      Check(ava::ValidateToken(token + "\r\n") == token);
    });
    Test("token rejects empty, short and oversized values", [&] {
      for (const auto& value : {std::string{}, std::string(31, 'a'), std::string(257, 'a')}) {
        Reject([&] { (void)ava::ValidateToken(value); });
      }
    });
    Test("token rejects internal whitespace and control bytes", [&] {
      for (const char ch : {' ', '\n', '\r', '\t', '\0', '\x7f'}) {
        Reject([&] { (void)ava::ValidateToken(token + ch + "x"); });
      }
    });
    Test("token rejects non-ASCII and unsupported punctuation", [&] {
      Reject([&] { (void)ava::ValidateToken(token + '\xff'); });
      Reject([&] { (void)ava::ValidateToken(token + ':'); });
    });
    Test("authorization accepts exactly one matching Bearer value", [&] {
      Check(ava::IsAuthorized(1, "Bearer " + token, token));
    });
    Test("authorization rejects missing and duplicate headers", [&] {
      Check(!ava::IsAuthorized(0, "Bearer " + token, token));
      Check(!ava::IsAuthorized(2, "Bearer " + token, token));
    });
    Test("authorization rejects wrong token at either end", [&] {
      auto changed = token;
      changed.front() = 'b';
      Check(!ava::IsAuthorized(1, "Bearer " + changed, token));
      changed = token;
      changed.back() = 'b';
      Check(!ava::IsAuthorized(1, "Bearer " + changed, token));
    });
    Test("authorization rejects length mismatch and empty token", [&] {
      Check(!ava::IsAuthorized(1, "Bearer " + token + "x", token));
      Check(!ava::IsAuthorized(1, "Bearer " + token.substr(1), token));
      Check(!ava::IsAuthorized(1, "Bearer ", ""));
    });
    Test("authorization uses exact documented Bearer syntax", [&] {
      for (const auto& prefix : {"bearer ", "Bearer", "Basic ", "Bearer  "}) {
        Check(!ava::IsAuthorized(1, prefix + token, token));
      }
      Check(!ava::IsAuthorized(1, "Bearer " + token + "\r\n", token));
    });
    Test("name accepts greeting text and 128-byte boundary", [] {
      Check(ava::IsValidName("AVA"));
      Check(ava::IsValidName(std::string(128, 'x')));
    });
    Test("name rejects empty and oversized text", [] {
      Check(!ava::IsValidName(""));
      Check(!ava::IsValidName(std::string(129, 'x')));
    });
    Test("name rejects log-injection and embedded NUL", [] {
      Check(!ava::IsValidName("AVA\nforged event"));
      Check(!ava::IsValidName(std::string("A\0B", 3)));
      Check(!ava::IsValidName("A\x7f"));
    });
    Test("port accepts documented boundaries", [] {
      Check(ava::ParsePort("0") == 0);
      Check(ava::ParsePort("50051") == 50051);
      Check(ava::ParsePort("65535") == 65535);
    });
    Test("port rejects signs, whitespace, overflow and hostnames", [] {
      for (const char* value : {"", "-1", "+1", " 80", "65536", "9999999999", "localhost:80"}) {
        Reject([&] { (void)ava::ParsePort(value); });
      }
    });
    Fixture fixture;
    Test("file accepts exact byte limit", [&] {
      Check(ava::ReadFileBounded(fixture.Write("exact", "1234"), 4) == "1234");
    });
    Test("file rejects one byte over limit", [&] {
      Reject([&] { (void)ava::ReadFileBounded(fixture.Write("big", "12345"), 4); });
    });
    Test("file rejects empty file", [&] {
      Reject([&] { (void)ava::ReadFileBounded(fixture.Write("empty", ""), 4); });
    });
    Test("file rejects directory and missing path", [&] {
      Reject([&] { (void)ava::ReadFileBounded(fixture.dir.string(), 4); });
      Reject([&] { (void)ava::ReadFileBounded((fixture.dir / "missing").string(), 4); });
    });
    Test("file rejects invalid size limits", [&] {
      const auto path = fixture.Write("limit", "x");
      Reject([&] { (void)ava::ReadFileBounded(path, 0); });
      Reject([&] { (void)ava::ReadFileBounded(path, 1024 * 1024 + 1); });
    });
    Test("SIGINT sets stop flag", [] {
      ava::stop_requested.store(false);
      auto previous = std::signal(SIGINT, ava::HandleSignal);
      Check(previous != SIG_ERR);
      const int result = std::raise(SIGINT);
      std::signal(SIGINT, previous);
      Check(result == 0 && ava::stop_requested.load());
    });
    Test("SIGTERM on worker thread is visible to main", [] {
      ava::stop_requested.store(false);
      auto previous = std::signal(SIGTERM, ava::HandleSignal);
      Check(previous != SIG_ERR);
      int result = -1;
      std::thread worker([&] { result = std::raise(SIGTERM); });
      worker.join();
      std::signal(SIGTERM, previous);
      Check(result == 0 && ava::stop_requested.load());
    });
    std::cout << passed << " test groups passed\n";
    return 0;
  } catch (const std::exception& error) {
    std::cerr << "FAIL after " << passed << " groups: " << error.what() << '\n';
    return 1;
  }
}
