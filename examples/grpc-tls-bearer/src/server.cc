#include <chrono>
#include <csignal>
#include <cstdlib>
#include <iostream>
#include <memory>
#include <stdexcept>
#include <string>
#include <string_view>
#include <thread>
#include <utility>

#include <grpcpp/grpcpp.h>
#include "helloworld.grpc.pb.h"
#include "hardening.h"

namespace {

class GreeterService final : public helloworld::Greeter::Service {
 public:
  explicit GreeterService(std::string token) : token_(std::move(token)) {}

  grpc::Status SayHello(grpc::ServerContext* context,
                       const helloworld::HelloRequest* request,
                       helloworld::HelloReply* reply) override {
    const auto& metadata = context->client_metadata();
    const auto range = metadata.equal_range("authorization");
    // Reject missing AND duplicate authorization fields (even identical ones).
    if (range.first == range.second) return Unauthenticated();
    auto next = range.first;
    ++next;
    const std::string_view value(range.first->second.data(),
                                 range.first->second.size());
    if (next != range.second || !ava::IsAuthorized(1, value, token_)) {
      return Unauthenticated();
    }
    if (!ava::IsValidName(request->name())) {
      return {grpc::StatusCode::INVALID_ARGUMENT,
              "Name must contain 1 to 128 bytes without control characters"};
    }
    if (context->IsCancelled()) {
      return {grpc::StatusCode::CANCELLED, "Request cancelled"};
    }
    reply->set_message("Hello " + request->name());
    return grpc::Status::OK;
  }

 private:
  static grpc::Status Unauthenticated() {
    return {grpc::StatusCode::UNAUTHENTICATED, "Unauthorized"};
  }
  const std::string token_;
};

}  // namespace

int main() {
  try {
    if (std::signal(SIGINT, ava::HandleSignal) == SIG_ERR ||
        std::signal(SIGTERM, ava::HandleSignal) == SIG_ERR) {
      throw std::runtime_error("Could not register signal handlers");
    }
    auto token = ava::ValidateToken(
        ava::ReadFileBounded(ava::RequireEnv("TOKEN_FILE"), 1024));
    grpc::SslServerCredentialsOptions tls;
    tls.pem_key_cert_pairs.push_back({
        ava::ReadFileBounded(ava::RequireEnv("TLS_KEY_FILE"), 64 * 1024),
        ava::ReadFileBounded(ava::RequireEnv("TLS_CERT_FILE"), 64 * 1024)});
    // Server-authenticated TLS plus the Bearer token; this is NOT mutual TLS.
    tls.client_certificate_request = GRPC_SSL_DONT_REQUEST_CLIENT_CERTIFICATE;
    auto credentials = grpc::SslServerCredentials(tls);
    if (!credentials) throw std::runtime_error("Invalid TLS credentials");

    const char* port_setting = std::getenv("AVA_GRPC_PORT");
    const auto port = ava::ParsePort(port_setting ? port_setting : "50051");
    const std::string address = "127.0.0.1:" + std::to_string(port);
    GreeterService service(std::move(token));
    grpc::ServerBuilder builder;
    builder.SetMaxReceiveMessageSize(64 * 1024);
    builder.SetMaxSendMessageSize(64 * 1024);
    builder.AddChannelArgument("grpc.max_metadata_size", 8 * 1024);
    builder.AddChannelArgument("grpc.max_concurrent_streams", 32);
    builder.AddChannelArgument("grpc.so_reuseport", 0);
    grpc::ResourceQuota quota;
    quota.Resize(64 * 1024 * 1024);
    quota.SetMaxThreads(32);
    builder.SetResourceQuota(quota);
    int selected_port = 0;
    builder.AddListeningPort(address, credentials, &selected_port);
    builder.RegisterService(&service);
    auto server = builder.BuildAndStart();
    if (!server || selected_port == 0) {
      throw std::runtime_error("Could not start TLS gRPC server");
    }
    std::cout << "TLS server listening on 127.0.0.1:" << selected_port << '\n'
              << std::flush;
    // No shutdown thread and no volatile cross-thread flag. The handler only
    // stores a lock-free atomic; all gRPC/iostream operations stay outside it.
    while (!ava::stop_requested.load(std::memory_order_relaxed)) {
      std::this_thread::sleep_for(std::chrono::milliseconds(100));
    }
    server->Shutdown(std::chrono::system_clock::now() +
                     std::chrono::seconds(5));
    server->Wait();
    // This grace period cancels outstanding RPCs; it cannot force an arbitrary
    // non-cooperative synchronous application handler to return.
    std::cout << "Server stopped\n";
    return 0;
  } catch (const std::exception& error) {
    std::cerr << "Startup/runtime error: " << error.what() << '\n';
    return 1;
  }
}
