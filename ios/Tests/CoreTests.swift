import XCTest
@testable import BortleCore

final class CoreTests: XCTestCase {
    private func fixture() throws -> AtlasTile {
        let url = try XCTUnwrap(Bundle.module.url(forResource: "Fixtures/tile_22_22", withExtension: "bin"))
        let id = try XCTUnwrap(TileID(Coordinate(latitude: 42, longitude: -74)))
        return try AtlasTile(id: id, bytes: Data(contentsOf: url))
    }

    private func land() throws -> LandMask {
        let url = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
            .appendingPathComponent("../Bortle/Resources/land.bin")
        return try XCTUnwrap(LandMask(Data(contentsOf: url)))
    }

    /// Expected values come from a separate port of the atlas website's own decoder.
    func testReadingsMatchAtlasWebsite() throws {
        let tile = try fixture()
        let cases: [(Double, Double, Double)] = [
            (40.758, -73.9855, 16.738386542439237), // Times Square
            (42.05, -74.45, 21.573652868534133),    // Catskills
            (44.0, -74.6, 21.90698514957947),       // Adirondacks
            (41.05, -71.95, 20.999160579589216),    // Montauk
            (40.0, -75.0, 17.886970454619476),      // south-west corner of the tile
        ]
        for (lat, lon, expected) in cases {
            let r = tile.reading(at: Coordinate(latitude: lat, longitude: lon))
            XCTAssertEqual(r.magnitude, expected, accuracy: 1e-9, "\(lat), \(lon)")
        }
    }

    func testBortleClassesOfKnownPlaces() throws {
        let tile = try fixture()
        for (lat, lon, expected) in [(40.758, -73.9855, 9), (41.05, -71.95, 5), (42.05, -74.45, 4), (44.0, -74.6, 2)] {
            let r = tile.reading(at: Coordinate(latitude: lat, longitude: lon))
            XCTAssertEqual(r.bortleClass.number, expected)
        }
        for ratio in stride(from: 0.0, through: 1000, by: 0.05) {
            XCTAssertTrue((1...9).contains(BortleScale.value(forRatio: ratio)))
        }
    }

    func testTileNumbering() {
        XCTAssertEqual(TileID(Coordinate(latitude: 40.7, longitude: -74))?.fileName, "binary_tile_22_22.dat.gz")
        XCTAssertEqual(TileID(Coordinate(latitude: -65, longitude: 180))?.fileName, "binary_tile_1_1.dat.gz")
        XCTAssertEqual(TileID(Coordinate(latitude: 74.99, longitude: 179.99))?.fileName, "binary_tile_72_28.dat.gz")
        XCTAssertNil(TileID(Coordinate(latitude: 78, longitude: 15)))
        XCTAssertNil(TileID(Coordinate(latitude: -70, longitude: 15)))
    }

    func testBortleValueIsContinuousAndMatchesClass() {
        for (i, limit) in BortleScale.limits.enumerated() {
            let edge = Double(i) + 1.5
            XCTAssertEqual(BortleScale.value(forRatio: limit * 0.999999), edge, accuracy: 1e-3)
            XCTAssertEqual(BortleScale.value(forRatio: limit), edge, accuracy: 1e-3)
            XCTAssertEqual(BortleScale.classNumber(forRatio: limit), i + 2)
        }
        XCTAssertEqual(SkyReading(ratio: 0).bortle, 1)
        XCTAssertEqual(SkyReading(ratio: 500).bortle, 9)
        XCTAssertEqual(SkyReading(ratio: 500).bortleClass.number, 9)
    }

    func testRejectsBrokenFiles() throws {
        let id = try XCTUnwrap(TileID(Coordinate(latitude: 42, longitude: -74)))
        XCTAssertThrowsError(try AtlasTile(id: id, bytes: Data(count: 10)))
        XCTAssertThrowsError(try Gzip.deflateStream(in: Data("<!DOCTYPE html> not found".utf8)))
    }

    func testGzipHeaderWithFileName() throws {
        // Same header shape as the atlas files: flag 8, name "bi".
        let header: [UInt8] = [0x1f, 0x8b, 8, 8, 0, 0, 0, 0, 0, 3, 0x62, 0x69, 0]
        let file = Data(header + [1, 2, 3] + [UInt8](repeating: 9, count: 8))
        XCTAssertEqual([UInt8](try Gzip.deflateStream(in: file)), [1, 2, 3])
    }

    func testLandMask() throws {
        let m = try land()
        XCTAssertTrue(m.isLand(Coordinate(latitude: 37.8, longitude: -119.5)))  // Yosemite
        XCTAssertTrue(m.isLand(Coordinate(latitude: -25.3, longitude: 131)))    // Uluru
        XCTAssertFalse(m.isLand(Coordinate(latitude: 37.7, longitude: -123.2))) // Pacific
        XCTAssertFalse(m.isLand(Coordinate(latitude: 43, longitude: -87)))      // Lake Michigan
    }

    func testDarkSpotSearchFromAlbany() throws {
        let tile = try fixture(), mask = try land()
        let origin = Coordinate(latitude: 42.65, longitude: -73.75)
        let home = tile.reading(at: origin)
        let search = DarkSpotSearch(origin: origin, radiusKm: 100)
        XCTAssertEqual(search.tilesNeeded, [tile.id])
        let areas = search.areas(darkerThan: home, tiles: [tile.id: tile], land: mask)
        XCTAssertFalse(areas.isEmpty)
        XCTAssertLessThanOrEqual(areas.count, DarkSpotSearch.maximumAreas)
        XCTAssertGreaterThan(Set(areas.map(\.reading.bortleClass)).count, 1)
        for a in areas {
            XCTAssertLessThanOrEqual(a.distanceKm, 100)
            XCTAssertLessThanOrEqual(a.reading.bortle, home.bortle - 0.5)
            XCTAssertTrue(mask.isLand(a.center))
        }
        for (i, a) in areas.enumerated() {
            for b in areas[(i + 1)...] { XCTAssertGreaterThan(a.center.distanceKm(to: b.center), 17.9) }
        }
    }

    func testSearchAcrossDateLineAndNearAtlasEdge() {
        let fiji = DarkSpotSearch(origin: Coordinate(latitude: -16.8, longitude: 179.95), radiusKm: 100)
        XCTAssertEqual(Set(fiji.tilesNeeded.map(\.x)), [1, 72])
        XCTAssertTrue(DarkSpotSearch(origin: Coordinate(latitude: 78, longitude: 15), radiusKm: 100).cells.isEmpty)
    }
}
