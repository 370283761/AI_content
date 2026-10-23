// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "DeveloperLoop",
    platforms: [.macOS(.v13)],
    products: [.executable(name: "DeveloperLoop", targets: ["DeveloperLoop"])],
    targets: [
        .executableTarget(name: "DeveloperLoop"),
    ]
)
