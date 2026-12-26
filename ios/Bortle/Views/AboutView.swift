import SwiftUI

struct AboutView: View {
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                Section("What is measured") {
                    Text("Satellites record the light coming off the ground. A model then works out how much of it scatters back down from straight overhead. That is the sky brightness figure, on a grid with points less than 1 km apart.")
                    Text("Sky brightness is not the Bortle number. It runs the other way: about 22 is a perfectly dark sky and about 17 is a big city center. Bortle runs from 1 (darkest) to 9 (brightest).")
                }
                Section("Why Bortle is an estimate") {
                    Text("The Bortle scale describes how the whole sky looks to your eyes, right down to the horizon. Glow from a nearby city can make a site worse than its overhead brightness suggests. Moonlight, haze, snow and a streetlight next to you also matter, and none of them are included here.")
                    Text("Other apps may show one class lower between 4 and 7. This app follows US National Park Service observations, where the usual conversion often came out too dark.")
                }
                Section("Source") {
                    Text("Light Pollution Atlas \(String(AtlasStore.year)) by David Lorenz, using VIIRS data from the Earth Observation Group. The atlas reports overhead brightness only. The Bortle estimate is this app's own, not the atlas's.")
                    Link("View the atlas", destination: URL(string: "https://djlorenz.github.io/astronomy/lp/")!)
                    Link("Brightness and Bortle compared", destination: URL(string: "https://djlorenz.github.io/astronomy/lp/bortle.html")!)
                }
            }
            .navigationTitle("About this number")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
        }
    }
}
