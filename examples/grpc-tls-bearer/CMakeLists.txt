cmake_minimum_required(VERSION 3.16)
project(ava_tls_bearer_greeter LANGUAGES CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

find_package(OpenSSL REQUIRED COMPONENTS Crypto)
find_package(Threads REQUIRED)
add_library(ava_hardening src/hardening.cc)
target_include_directories(ava_hardening PUBLIC src)
target_link_libraries(ava_hardening PUBLIC OpenSSL::Crypto Threads::Threads)
if(MSVC)
  target_compile_options(ava_hardening PRIVATE /W4)
else()
  target_compile_options(ava_hardening PRIVATE -Wall -Wextra -Wpedantic)
endif()

enable_testing()
add_executable(hardening_tests tests/hardening_test.cc)
target_link_libraries(hardening_tests PRIVATE ava_hardening)
add_test(NAME hardening_unit COMMAND hardening_tests)

option(AVA_BUILD_GRPC "Build the gRPC server and integration test client" ON)
option(AVA_REQUIRE_INTEGRATION_TESTS "Fail configuration if the POSIX TLS test cannot run" OFF)
if(AVA_REQUIRE_INTEGRATION_TESTS AND NOT AVA_BUILD_GRPC)
  message(FATAL_ERROR "Integration tests require AVA_BUILD_GRPC=ON")
endif()
if(AVA_BUILD_GRPC)
  find_package(Protobuf REQUIRED)
  find_package(gRPC CONFIG REQUIRED)
  add_custom_command(
    OUTPUT helloworld.pb.cc helloworld.pb.h helloworld.grpc.pb.cc helloworld.grpc.pb.h
    COMMAND protobuf::protoc
    ARGS --cpp_out=${CMAKE_CURRENT_BINARY_DIR}
         --grpc_out=${CMAKE_CURRENT_BINARY_DIR}
         --plugin=protoc-gen-grpc=$<TARGET_FILE:gRPC::grpc_cpp_plugin>
         --proto_path=${CMAKE_CURRENT_SOURCE_DIR}/proto
         ${CMAKE_CURRENT_SOURCE_DIR}/proto/helloworld.proto
    DEPENDS proto/helloworld.proto protobuf::protoc gRPC::grpc_cpp_plugin
    VERBATIM)
  add_library(greeter_proto helloworld.pb.cc helloworld.grpc.pb.cc)
  target_include_directories(greeter_proto PUBLIC ${CMAKE_CURRENT_BINARY_DIR})
  target_link_libraries(greeter_proto PUBLIC protobuf::libprotobuf gRPC::grpc++)
  add_executable(ava_greeter src/server.cc)
  target_link_libraries(ava_greeter PRIVATE greeter_proto ava_hardening)
  add_executable(grpc_test_client tests/grpc_test_client.cc)
  target_link_libraries(grpc_test_client PRIVATE greeter_proto ava_hardening)
  find_package(Python3 COMPONENTS Interpreter)
  find_program(OPENSSL_CLI openssl)
  if(Python3_Interpreter_FOUND AND OPENSSL_CLI AND UNIX)
    add_test(NAME tls_bearer_integration
      COMMAND ${Python3_EXECUTABLE} ${CMAKE_CURRENT_SOURCE_DIR}/tests/integration.py
        $<TARGET_FILE:ava_greeter> $<TARGET_FILE:grpc_test_client> ${OPENSSL_CLI})
    set_tests_properties(tls_bearer_integration PROPERTIES TIMEOUT 90)
  elseif(AVA_REQUIRE_INTEGRATION_TESTS)
    message(FATAL_ERROR "TLS integration tests require UNIX, Python 3 and the openssl CLI")
  endif()
endif()
