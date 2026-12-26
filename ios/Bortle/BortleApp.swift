import SwiftUI

@main
struct BortleApp: App {
    @StateObject private var model = SkyModel()

    var body: some Scene {
        WindowGroup {
            TabView {
                MySkyView()
                    .tabItem { Label("My Sky", systemImage: "moon.stars.fill") }
                DarkerPlacesView()
                    .tabItem { Label("Darker Places", systemImage: "map.fill") }
            }
            .environmentObject(model)
            .preferredColorScheme(.dark)
        }
    }
}
