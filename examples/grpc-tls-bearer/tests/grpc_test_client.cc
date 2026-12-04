// Test-only client. Tokens/keys are never accepted as command-line arguments.
#include <chrono>
#include <cstdlib>
#include <iostream>
#include <stdexcept>
#include <string>
#include <grpcpp/grpcpp.h>
#include "helloworld.grpc.pb.h"
#include "hardening.h"

int main(int argc, char** argv) {
  try {
    if (argc != 4) throw std::runtime_error("Usage: client target mode expected-code");
    const std::string mode(argv[2]);
    grpc::SslCredentialsOptions tls;
    tls.pem_root_certs = ava::ReadFileBounded(ava::RequireEnv("TEST_CA_FILE"), 64 * 1024);
    grpc::ChannelArguments args;
    if (mode == "wrong-host") args.SetSslTargetNameOverride("invalid.example.test");
    auto creds = mode == "plaintext" ? grpc::InsecureChannelCredentials()
                                     : grpc::SslCredentials(tls);
    auto channel = grpc::CreateCustomChannel(argv[1], creds, args);
    auto stub = helloworld::Greeter::NewStub(channel);
    grpc::ClientContext context;
    context.set_deadline(std::chrono::system_clock::now() + std::chrono::seconds(3));
    const auto token = ava::ValidateToken(
        ava::ReadFileBounded(ava::RequireEnv("TOKEN_FILE"), 1024));
    // Never send a token over the deliberately plaintext negative-test channel.
    if (mode != "missing" && mode != "plaintext") {
      context.AddMetadata("authorization", "Bearer " +
          (mode == "wrong" ? std::string(token.size(), 'z') : token));
    }
    if (mode == "duplicate") context.AddMetadata("authorization", "Bearer " + token);
    helloworld::HelloRequest request;
    request.set_name(mode == "long-name" ? std::string(129, 'x') :
                     mode == "oversize" ? std::string(70 * 1024, 'x') : "AVA");
    helloworld::HelloReply reply;
    const auto status = stub->SayHello(&context, request, &reply);
    const auto expected = std::stoi(argv[3]);
    if (static_cast<int>(status.error_code()) != expected ||
        (status.ok() && reply.message() != "Hello AVA")) {
      std::cerr << "Unexpected RPC status " << status.error_code() << '\n';
      return 1;
    }
    std::cout << "PASS " << mode << '\n';
    return 0;
  } catch (const std::exception& error) {
    std::cerr << error.what() << '\n';
    return 1;
  }
}
