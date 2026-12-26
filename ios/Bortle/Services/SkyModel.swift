import CoreLocation
import SwiftUI

/// What the user judged by eye, and where.
struct EyeCheck: Codable {
    let classNumber: Int
    let date: Date
    let coordinate: Coordinate
}

@MainActor
final class SkyModel: ObservableObject {
    struct Sky {
        let coordinate: Coordinate
        let reading: SkyReading
        let isPrecise: Bool
        var placeName: String?
    }

    enum Places {
        case idle
        case searching
        case found([DarkPlace])
        case failed(String)
    }

    @Published private(set) var sky: Sky?
    @Published private(set) var isLoading = false
    @Published private(set) var errorMessage: String?
    @Published private(set) var needsPermission = false
    @Published private(set) var places: Places = .idle
    @Published private var eyeChecks: [EyeCheck] = []

    private let atlas = AtlasStore()
    private let location = LocationProvider()
    private var searchTask: Task<Void, Never>?
    private static let checksKey = "eyeChecks"

    init() {
        if let data = UserDefaults.standard.data(forKey: Self.checksKey),
           let saved = try? JSONDecoder().decode([EyeCheck].self, from: data) {
            eyeChecks = saved
        }
    }

    /// Runs in its own task, because SwiftUI can cancel a pull-to-refresh early.
    func refresh() async {
        await Task { await load() }.value
    }

    private func load() async {
        guard !isLoading else { return }
        isLoading = true
        errorMessage = nil
        needsPermission = false
        defer { isLoading = false }
        do {
            let fix = try await location.current()
            let c = Coordinate(latitude: fix.coordinate.latitude, longitude: fix.coordinate.longitude)
            let reading = try await atlas.reading(at: c)
            let moved = sky.map { $0.coordinate.distanceKm(to: c) > 1 } ?? true
            sky = Sky(coordinate: c, reading: reading, isPrecise: location.isPrecise,
                      placeName: moved ? nil : sky?.placeName)
            if moved {
                searchTask?.cancel()
                places = .idle
            }
            if sky?.placeName == nil,
               let mark = try? await CLGeocoder().reverseGeocodeLocation(fix).first {
                sky?.placeName = mark.locality ?? mark.subAdministrativeArea ?? mark.name
            }
        } catch {
            needsPermission = (error as? LocationError) == .denied
            errorMessage = error.localizedDescription
        }
    }

    func findPlaces(radiusKm: Double) {
        guard let sky else { return }
        searchTask?.cancel()
        places = .searching
        searchTask = Task {
            do {
                let found = try await PlaceFinder(atlas: atlas)
                    .places(near: sky.coordinate, home: sky.reading, radiusKm: radiusKm)
                if !Task.isCancelled { places = .found(found) }
            } catch {
                if !Task.isCancelled { places = .failed(error.localizedDescription) }
            }
        }
    }

    /// The latest check made within 2 km of the current reading.
    var eyeCheckHere: EyeCheck? {
        guard let sky else { return nil }
        return eyeChecks.last { $0.coordinate.distanceKm(to: sky.coordinate) < 2 }
    }

    func saveEyeCheck(_ classNumber: Int) {
        guard let sky else { return }
        eyeChecks.append(EyeCheck(classNumber: classNumber, date: Date(), coordinate: sky.coordinate))
        if let data = try? JSONEncoder().encode(eyeChecks) {
            UserDefaults.standard.set(data, forKey: Self.checksKey)
        }
    }
}
