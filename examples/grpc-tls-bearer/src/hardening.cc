#include "hardening.h"

#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <stdexcept>
#include <openssl/crypto.h>

namespace ava {

std::string RequireEnv(const char* name) {
  const char* value = std::getenv(name);
  if (value == nullptr || *value == '\0') {
    throw std::runtime_error(std::string(name) + " must be set");
  }
  return value;
}

std::string ReadFileBounded(const std::string& path, std::size_t limit) {
  // Configuration paths must be trusted, stable regular files. This is not a
  // race-resistant filesystem sandbox or a permissions/ownership validator.
  if (limit == 0 || limit > 1024 * 1024 ||
      !std::filesystem::is_regular_file(path)) {
    throw std::runtime_error("Invalid configuration file or size limit");
  }
  std::ifstream file(path, std::ios::binary);
  if (!file) throw std::runtime_error("Cannot open configuration file");
  std::string data(limit + 1, '\0');
  file.read(data.data(), static_cast<std::streamsize>(data.size()));
  const auto count = static_cast<std::size_t>(file.gcount());
  if (file.bad() || (file.fail() && !file.eof()) || count == 0 || count > limit) {
    throw std::runtime_error("Empty, unreadable or oversized configuration file");
  }
  data.resize(count);
  return data;
}

std::string ValidateToken(std::string token) {
  while (!token.empty() && (token.back() == '\n' || token.back() == '\r')) {
    token.pop_back();
  }
  if (token.size() < 32 || token.size() > 256) {
    throw std::runtime_error("Token must contain 32 to 256 ASCII characters");
  }
  for (const unsigned char ch : token) {
    const bool alpha_numeric = (ch >= 'a' && ch <= 'z') ||
        (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9');
    if (!alpha_numeric && std::string_view("-._~+/=").find(
                              static_cast<char>(ch)) == std::string_view::npos) {
      throw std::runtime_error("Token contains an unsupported character");
    }
  }
  return token;
}

unsigned ParsePort(std::string_view value) {
  if (value.empty() || value.size() > 5) {
    throw std::runtime_error("AVA_GRPC_PORT must be an integer from 0 to 65535");
  }
  unsigned port = 0;
  for (const char ch : value) {
    if (ch < '0' || ch > '9') throw std::runtime_error("Invalid port");
    port = port * 10U + static_cast<unsigned>(ch - '0');
  }
  if (port > 65535) throw std::runtime_error("Invalid port");
  return port;
}

bool IsAuthorized(std::size_t header_count, std::string_view header,
                  std::string_view token) noexcept {
  constexpr std::string_view prefix = "Bearer ";
  if (header_count != 1 || token.empty() || header.size() <= prefix.size() ||
      header.substr(0, prefix.size()) != prefix) return false;
  const auto candidate = header.substr(prefix.size());
  // The token length is not concealed. For equal lengths the comparison time
  // does not depend on the secret's content; no hand-written crypto routine.
  return candidate.size() == token.size() &&
      CRYPTO_memcmp(candidate.data(), token.data(), token.size()) == 0;
}

bool IsValidName(std::string_view name) noexcept {
  if (name.empty() || name.size() > 128) return false;
  for (const unsigned char ch : name) {
    if (ch < 0x20 || ch == 0x7f) return false;
  }
  return true;
}

}  // namespace ava
