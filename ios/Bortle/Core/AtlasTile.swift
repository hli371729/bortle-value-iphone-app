import Foundation

/// The atlas is cut into 5° squares, numbered from 1 starting at 180°W, 65°S.
struct TileID: Hashable, Sendable {
    let x: Int
    let y: Int

    /// Nil outside the atlas, which covers 65°S to 75°N.
    init?(_ c: Coordinate) {
        guard c.latitude >= -65, c.latitude < 75 else { return nil }
        x = Int((Coordinate.wrapLongitude(c.longitude) + 180) / 5) + 1
        y = Int((c.latitude + 65) / 5) + 1
    }

    var fileName: String { "binary_tile_\(x)_\(y).dat.gz" }
}

/// One decoded tile: 600 × 600 points, 1/120° apart (under 1 km).
struct AtlasTile: Sendable {
    static let size = 600

    enum DecodeError: Error { case badFormat }

    let id: TileID
    /// Log-compressed brightness, row by row from the south-west corner.
    private let levels: [Int16]

    /// `bytes` is the unzipped file: a two-byte starting value, then one-byte
    /// steps. The first point in a row steps from the row below it, and every
    /// other point steps from its western neighbour.
    init(id: TileID, bytes: Data) throws {
        let n = Self.size
        guard bytes.count == n * n + 1 else { throw DecodeError.badFormat }
        let raw = bytes.map { Int(Int8(bitPattern: $0)) }
        var out = [Int16](repeating: 0, count: n * n)
        var rowStart = 128 * raw[0] + raw[1]
        for row in 0..<n {
            if row > 0 { rowStart += raw[n * row + 1] }
            var level = rowStart
            out[n * row] = Int16(clamping: level)
            for col in 1..<n {
                level += raw[n * row + col + 1]
                out[n * row + col] = Int16(clamping: level)
            }
        }
        self.id = id
        levels = out
    }

    func reading(at c: Coordinate) -> SkyReading {
        let (row, col) = position(of: c)
        return Self.reading(level: Double(levels[Self.size * row + col]))
    }

    /// Average over the 0.1° cell containing the coordinate.
    func cellReading(at c: Coordinate) -> SkyReading {
        let (row, col) = position(of: c)
        let r0 = row / 12 * 12, c0 = col / 12 * 12
        var sum = 0
        for r in r0..<(r0 + 12) {
            for k in c0..<(c0 + 12) { sum += Int(levels[Self.size * r + k]) }
        }
        return Self.reading(level: Double(sum) / 144)
    }

    private func position(of c: Coordinate) -> (row: Int, col: Int) {
        let east = Coordinate.wrapLongitude(c.longitude) + 180 - Double(id.x - 1) * 5
        let north = c.latitude + 65 - Double(id.y - 1) * 5
        let last = Self.size - 1
        return (min(last, max(0, Int(north * 120))), min(last, max(0, Int(east * 120))))
    }

    private static func reading(level: Double) -> SkyReading {
        SkyReading(ratio: 5.0 / 195.0 * (exp(0.0195 * level) - 1))
    }
}

enum Gzip {
    enum GzipError: Error { case badHeader }

    /// The raw deflate stream inside a gzip file.
    static func deflateStream(in file: Data) throws -> Data {
        let b = [UInt8](file)
        guard b.count > 18, b[0] == 0x1f, b[1] == 0x8b, b[2] == 8 else { throw GzipError.badHeader }
        let flags = b[3]
        var i = 10
        if flags & 4 != 0 { i += 2 + Int(b[10]) + Int(b[11]) << 8 }
        for flag: UInt8 in [8, 16] where flags & flag != 0 {
            while i < b.count, b[i] != 0 { i += 1 }
            i += 1
        }
        if flags & 2 != 0 { i += 2 }
        guard i < b.count - 8 else { throw GzipError.badHeader }
        return Data(b[i..<(b.count - 8)])
    }
}
