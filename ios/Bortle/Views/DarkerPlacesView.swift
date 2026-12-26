import MapKit
import SwiftUI

struct DarkerPlacesView: View {
    private enum Order: String, CaseIterable, Identifiable {
        case darkest = "Darkest"
        case nearest = "Nearest"
        var id: Self { self }
    }

    @EnvironmentObject private var model: SkyModel
    @State private var order: Order = .darkest
    @State private var radiusKm = Distance.choices[1]
    @State private var selected: UUID?
    @State private var camera: MapCameraPosition = .automatic

    var body: some View {
        NavigationStack {
            Group {
                if let sky = model.sky {
                    content(sky)
                } else {
                    ContentUnavailableView("Waiting for your location", systemImage: "location",
                                           description: Text("Open My Sky to get a reading first."))
                }
            }
            .navigationTitle("Darker Places")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Menu {
                        Picker("Search distance", selection: $radiusKm) {
                            ForEach(Distance.choices, id: \.self) { Text("Within \(Distance.text($0))").tag($0) }
                        }
                    } label: {
                        Text(Distance.text(radiusKm))
                    }
                    .accessibilityLabel("Search distance, \(Distance.text(radiusKm))")
                }
            }
        }
        .onAppear {
            if case .idle = model.places { search() }
        }
        .onChange(of: radiusKm) { search() }
        .onChange(of: model.sky?.coordinate) {
            if case .idle = model.places { search() }
        }
    }

    private func search() {
        selected = nil
        camera = .automatic
        model.findPlaces(radiusKm: radiusKm)
    }

    @ViewBuilder
    private func content(_ sky: SkyModel.Sky) -> some View {
        switch model.places {
        case .idle, .searching:
            ProgressView("Looking for darker skies…")
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        case .failed(let message):
            ContentUnavailableView {
                Label("Search didn't finish", systemImage: "wifi.exclamationmark")
            } description: {
                Text(message)
            } actions: {
                Button("Try Again", action: search)
            }
        case .found(let places) where places.isEmpty:
            ContentUnavailableView("Nothing darker nearby", systemImage: "moon.zzz",
                                   description: Text("No parks, campgrounds or beaches within \(Distance.text(radiusKm)) are clearly darker than your Bortle \(sky.reading.bortleClass.number). Try a longer distance."))
        case .found(let places):
            results(sorted(places))
        }
    }

    private func sorted(_ places: [DarkPlace]) -> [DarkPlace] {
        switch order {
        case .nearest:
            return places.sorted { $0.distanceKm < $1.distanceKm }
        case .darkest:
            return places.sorted {
                let a = $0.reading.bortleClass.number, b = $1.reading.bortleClass.number
                return a == b ? $0.distanceKm < $1.distanceKm : a < b
            }
        }
    }

    private func results(_ places: [DarkPlace]) -> some View {
        VStack(spacing: 0) {
            Map(position: $camera, selection: $selected) {
                UserAnnotation()
                ForEach(places) { place in
                    Marker(place.name, monogram: Text("\(place.reading.bortleClass.number)"),
                           coordinate: place.mapItem.placemark.coordinate)
                        .tint(.indigo)
                        .tag(place.id)
                }
            }
            .frame(height: 260)

            Picker("Sort by", selection: $order) {
                ForEach(Order.allCases) { Text($0.rawValue).tag($0) }
            }
            .pickerStyle(.segmented)
            .padding()

            ScrollViewReader { proxy in
                List {
                    Section {
                        ForEach(places) { place in
                            PlaceRow(place: place, isSelected: selected == place.id) {
                                selected = place.id
                            }
                            .id(place.id)
                        }
                    } footer: {
                        Text("Distances are in a straight line. Check that a place is open and safe after dark before you go.")
                    }
                }
                .listStyle(.plain)
                .onChange(of: selected) {
                    if let selected { withAnimation { proxy.scrollTo(selected, anchor: .top) } }
                }
            }
        }
    }
}

private struct PlaceRow: View {
    let place: DarkPlace
    let isSelected: Bool
    let onSelect: () -> Void

    var body: some View {
        HStack(spacing: 14) {
            Button(action: onSelect) {
                HStack(spacing: 14) {
                    Text("\(place.reading.bortleClass.number)")
                        .font(.system(.largeTitle, design: .serif).weight(.semibold))
                        .foregroundStyle(Color.accentColor)
                        .accessibilityLabel("Bortle \(place.reading.bortleClass.number)")
                    VStack(alignment: .leading, spacing: 3) {
                        Text(place.name).font(.headline)
                        Label("\(place.kind), \(Distance.text(place.distanceKm))", systemImage: place.symbol)
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                    Spacer(minLength: 0)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)

            Button {
                place.mapItem.openInMaps(launchOptions: [
                    MKLaunchOptionsDirectionsModeKey: MKLaunchOptionsDirectionsModeDriving,
                ])
            } label: {
                Label("Directions to \(place.name)", systemImage: "arrow.triangle.turn.up.right.circle.fill")
                    .labelStyle(.iconOnly)
                    .font(.title2)
                    .frame(width: 44, height: 44)
            }
            .buttonStyle(.borderless)
        }
        .listRowBackground(isSelected ? Color.indigo.opacity(0.35) : Color.clear)
    }
}

/// Miles or kilometres, following the phone's region.
private enum Distance {
    private static let usesMiles = Locale.current.measurementSystem != .metric
    private static let kmPerUnit = usesMiles ? 1.609344 : 1

    static let choices: [Double] = (usesMiles ? [30, 60, 120] : [50, 100, 200]).map { $0 * kmPerUnit }

    static func text(_ km: Double) -> String {
        "\(Int((km / kmPerUnit).rounded())) \(usesMiles ? "mi" : "km")"
    }
}
