#pragma once

#include <atomic>
#include <cstddef>
#include <string>
#include <string_view>

namespace ava {

// Only lock-free atomic operations are used inside the signal handler.
static_assert(std::atomic<bool>::is_always_lock_free,
              "Signal handling requires lock-free atomic<bool>");
inline std::atomic<bool> stop_requested{false};
inline void HandleSignal(int) noexcept {
  stop_requested.store(true, std::memory_order_relaxed);
}

std::string RequireEnv(const char* name);
std::string ReadFileBounded(const std::string& path, std::size_t limit);
std::string ValidateToken(std::string token);
unsigned ParsePort(std::string_view value);
bool IsAuthorized(std::size_t header_count, std::string_view header,
                  std::string_view token) noexcept;
bool IsValidName(std::string_view name) noexcept;

}  // namespace ava
