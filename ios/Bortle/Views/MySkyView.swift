import SwiftUI

struct MySkyView: View {
    @EnvironmentObject private var model: SkyModel
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.openURL) private var openURL
    @ScaledMetric(relativeTo: .largeTitle) private var numeralSize: CGFloat = 150
    @State private var showingEyeCheck = false
    @State private var showingAbout = false

    var body: some View {
        NavigationStack {
            ScrollView {
                if let sky = model.sky {
                    reading(sky)
                } else if let message = model.errorMessage {
                    problem(message)
                } else {
                    ProgressView("Reading your sky…")
                        .padding(.top, 220)
                        .frame(maxWidth: .infinity)
                }
            }
            .background { StarfieldView(bortle: model.sky?.reading.bortle ?? 4) }
            .refreshable { await model.refresh() }
            .navigationTitle(model.sky?.placeName ?? "My Sky")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { showingAbout = true } label: {
                        Label("About this number", systemImage: "info.circle")
                    }
                }
            }
        }
        .sheet(isPresented: $showingEyeCheck) { EyeCheckView() }
        .sheet(isPresented: $showingAbout) { AboutView() }
        .onChange(of: scenePhase, initial: true) {
            if scenePhase == .active { Task { await model.refresh() } }
        }
    }

    private func reading(_ sky: SkyModel.Sky) -> some View {
        let r = sky.reading
        return VStack(alignment: .leading, spacing: 28) {
            VStack(alignment: .leading, spacing: 0) {
                Text("Estimated Bortle class")
                    .font(.headline)
                Text("\(r.bortleClass.number)")
                    .font(.system(size: numeralSize, weight: .semibold, design: .serif))
                    .padding(.vertical, -12)
                Text(r.bortleClass.name)
                    .font(.title2.weight(.semibold))
                Text(r.bortleClass.look)
                    .foregroundStyle(.white.opacity(0.85))
                    .padding(.top, 6)
            }
            .accessibilityElement(children: .combine)

            VStack(spacing: 14) {
                row("On a finer scale", r.bortle.formatted(.number.precision(.fractionLength(1))))
                Divider()
                row("Sky brightness (22 is darkest)", "\(r.magnitude.formatted(.number.precision(.fractionLength(2)))) mag/arcsec²")
                Divider()
                row("Artificial light", artificialLight(r.ratio))
                if let check = model.eyeCheckHere {
                    Divider()
                    row("Your eyes, \(check.date.formatted(date: .abbreviated, time: .omitted))", "Class \(check.classNumber)")
                }
            }
            .padding(18)
            .background(.black.opacity(0.35), in: RoundedRectangle(cornerRadius: 16))

            if let message = model.errorMessage {
                Label("Not updated. \(message)", systemImage: "exclamationmark.triangle")
                    .font(.callout)
            }
            if !sky.isPrecise {
                VStack(alignment: .leading, spacing: 8) {
                    Label("Precise Location is off, so this could be a reading for a few miles away.",
                          systemImage: "location.slash")
                    Button("Open Settings", action: openSettings)
                }
                .font(.callout)
            }

            VStack(alignment: .leading, spacing: 12) {
                Text("This comes from \(String(AtlasStore.year)) satellite data and can be a class off. The Bortle scale is defined by what you see, so your own eyes have the final say.")
                    .font(.callout)
                    .foregroundStyle(.white.opacity(0.85))
                Button { showingEyeCheck = true } label: {
                    Label("Check by eye", systemImage: "eye")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .foregroundStyle(.black)
                .controlSize(.large)
            }
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 22)
        .padding(.vertical, 24)
    }

    private func row(_ title: String, _ value: String) -> some View {
        LabeledContent {
            Text(value).fontWeight(.semibold).monospacedDigit().foregroundStyle(.white)
        } label: {
            Text(title)
        }
        .accessibilityElement(children: .combine)
    }

    private func artificialLight(_ ratio: Double) -> String {
        if ratio < 0.01 { return "Under 1% of natural" }
        if ratio < 1 { return "\(ratio.formatted(.percent.precision(.fractionLength(0)))) of natural" }
        return "\(ratio.formatted(.number.precision(.fractionLength(ratio < 10 ? 1 : 0))))× natural"
    }

    private func problem(_ message: String) -> some View {
        VStack(spacing: 18) {
            Image(systemName: model.needsPermission ? "location.slash" : "cloud.moon")
                .font(.largeTitle)
            Text(message).multilineTextAlignment(.center)
            if model.needsPermission {
                Button("Open Settings", action: openSettings)
            } else {
                Button("Try Again") { Task { await model.refresh() } }
            }
        }
        .buttonStyle(.bordered)
        .padding(.horizontal, 32)
        .padding(.top, 180)
        .frame(maxWidth: .infinity)
    }

    private func openSettings() {
        if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) }
    }
}
