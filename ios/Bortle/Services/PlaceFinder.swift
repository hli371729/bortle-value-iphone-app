import MapKit

struct DarkPlace: Identifiable {
    let id = UUID()
    let name: String
    let kind: String
    let symbol: String
    let coordinate: Coordinate
    let distanceKm: Double
    let reading: SkyReading
    let mapItem: MKMapItem
}

enum PlaceError: LocalizedError {
    case searchFailed
    var errorDescription: String? { "Apple Maps couldn't search right now. Wait a minute and try again." }
}

/// Finds real parks, campgrounds and beaches in the dark areas, then reads the
/// atlas again at each one's own coordinates.
struct PlaceFinder {
    let atlas: AtlasStore

    func places(near origin: Coordinate, home: SkyReading, radiusKm: Double) async throws -> [DarkPlace] {
        guard let url = Bundle.main.url(forResource: "land", withExtension: "bin"),
              let land = LandMask(try Data(contentsOf: url)) else {
            preconditionFailure("land.bin is missing from the app bundle")
        }
        let search = DarkSpotSearch(origin: origin, radiusKm: radiusKm)
        let tiles = try await atlas.tiles(search.tilesNeeded)
        let areas = await Task.detached(priority: .userInitiated) {
            search.areas(darkerThan: home, tiles: tiles, land: land)
        }.value
        if areas.isEmpty { return [] }

        var found: [DarkPlace] = []
        var failures = 0
        for area in areas {
            try Task.checkCancellation()
            let items: [MKMapItem]
            do {
                items = try await Self.pointsOfInterest(around: area.center)
            } catch {
                failures += 1
                continue
            }
            let here = items.compactMap { item -> DarkPlace? in
                let c = Coordinate(latitude: item.placemark.coordinate.latitude,
                                   longitude: item.placemark.coordinate.longitude)
                let distance = origin.distanceKm(to: c)
                guard let name = item.name, distance <= radiusKm,
                      let id = TileID(c), let tile = tiles[id] else { return nil }
                let reading = tile.reading(at: c)
                guard reading.bortle <= home.bortle - DarkSpotSearch.minimumGain else { return nil }
                let (kind, symbol) = Self.describe(item.pointOfInterestCategory)
                return DarkPlace(name: name, kind: kind, symbol: symbol, coordinate: c,
                                 distanceKm: distance, reading: reading, mapItem: item)
            }
            .sorted { $0.reading.ratio < $1.reading.ratio }

            var kept = 0
            for place in here where kept < 3 {
                let duplicate = found.contains {
                    $0.name == place.name || $0.coordinate.distanceKm(to: place.coordinate) < 1
                }
                if !duplicate {
                    found.append(place)
                    kept += 1
                }
            }
        }
        if found.isEmpty, failures == areas.count { throw PlaceError.searchFailed }
        return found
    }

    private static func pointsOfInterest(around c: Coordinate) async throws -> [MKMapItem] {
        let center = CLLocationCoordinate2D(latitude: c.latitude, longitude: c.longitude)
        let request = MKLocalPointsOfInterestRequest(center: center, radius: 10_000)
        request.pointOfInterestFilter = MKPointOfInterestFilter(including: [.nationalPark, .park, .campground, .beach])
        do {
            return try await MKLocalSearch(request: request).start().mapItems
        } catch let error as MKError where error.code == .placemarkNotFound {
            return [] // nothing here, which is normal in remote areas
        }
    }

    private static func describe(_ category: MKPointOfInterestCategory?) -> (String, String) {
        switch category {
        case .some(.nationalPark): return ("National park", "mountain.2.fill")
        case .some(.campground): return ("Campground", "tent.fill")
        case .some(.beach): return ("Beach", "beach.umbrella.fill")
        default: return ("Park", "tree.fill")
        }
    }
}
