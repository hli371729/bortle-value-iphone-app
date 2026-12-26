// swift-tools-version:5.9
// Only for running the Core tests from a terminal with `swift test`.
// The app itself is built from Bortle.xcodeproj.
import PackageDescription

let package = Package(
    name: "BortleCore",
    platforms: [.macOS(.v13), .iOS(.v17)],
    targets: [
        .target(name: "BortleCore", path: "Bortle/Core"),
        .testTarget(name: "BortleCoreTests", dependencies: ["BortleCore"], path: "Tests", resources: [.copy("Fixtures")]),
    ]
)
