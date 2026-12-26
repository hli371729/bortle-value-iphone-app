import Foundation

/// Land or water for every 0.1° cell on Earth, one bit each, from 90°S, 180°W.
struct LandMask: Sendable {
    private let bits: [UInt8]

    init?(_ data: Data) {
        guard data.count == 450 * 1800 else { return nil }
        bits = [UInt8](data)
    }

    func isLand(_ c: Coordinate) -> Bool {
        let row = min(1799, max(0, Int((c.latitude + 90) * 10)))
        let col = min(3599, max(0, Int((Coordinate.wrapLongitude(c.longitude) + 180) * 10)))
        return bits[row * 450 + col / 8] & (1 << UInt8(col % 8)) != 0
    }
}

/// Picks areas worth searching for parks and campgrounds.
struct DarkSpotSearch: Sendable {
    struct Area: Hashable, Sendable {
        let center: Coordinate
        let distanceKm: Double
        let reading: SkyReading
    }

    let origin: Coordinate
    let radiusKm: Double

    /// Smallest improvement, in Bortle steps, that counts as darker.
    static let minimumGain = 0.5
    /// Apple Maps limits an app to about 50 searches a minute.
    static let maximumAreas = 16
    private static let spacingKm = 18.0

    /// Centres of all 0.1° cells within the radius and inside the atlas.
    var cells: [Coordinate] {
        let dLat = radiusKm / 111
        let widest = min(89, abs(origin.latitude) + dLat)
        let dLon = min(180, radiusKm / (111 * cos(widest * .pi / 180)))
        let rows = Int(((origin.latitude - dLat) * 10).rounded(.down))...Int(((origin.latitude + dLat) * 10).rounded(.down))
        let cols = Int(((origin.longitude - dLon) * 10).rounded(.down))...Int(((origin.longitude + dLon) * 10).rounded(.down))
        var out: [Coordinate] = []
        for row in rows {
            for col in cols {
                let c = Coordinate(latitude: (Double(row) + 0.5) / 10,
                                   longitude: Coordinate.wrapLongitude((Double(col) + 0.5) / 10))
                if TileID(c) != nil, origin.distanceKm(to: c) <= radiusKm { out.append(c) }
            }
        }
        return out
    }

    var tilesNeeded: Set<TileID> { Set(cells.compactMap { TileID($0) }) }

    /// The closest well-spaced areas in each darker class. Classes take turns, so
    /// the result mixes short drives with the darkest skies in range.
    func areas(darkerThan home: SkyReading, tiles: [TileID: AtlasTile], land: LandMask) -> [Area] {
        var byClass: [Int: [Area]] = [:]
        for c in cells where land.isLand(c) {
            guard let id = TileID(c), let tile = tiles[id] else { continue }
            let reading = tile.cellReading(at: c)
            guard reading.bortle <= home.bortle - Self.minimumGain else { continue }
            byClass[reading.bortleClass.number, default: []]
                .append(Area(center: c, distanceKm: origin.distanceKm(to: c), reading: reading))
        }
        var queues = byClass.sorted { $0.key < $1.key }
            .map { $0.value.sorted { $0.distanceKm > $1.distanceKm } } // nearest is last
        var picked: [Area] = []
        while picked.count < Self.maximumAreas, queues.contains(where: { !$0.isEmpty }) {
            for i in queues.indices where picked.count < Self.maximumAreas {
                while let next = queues[i].popLast() {
                    if picked.allSatisfy({ $0.center.distanceKm(to: next.center) >= Self.spacingKm }) {
                        picked.append(next)
                        break
                    }
                }
            }
        }
        return picked
    }
}
