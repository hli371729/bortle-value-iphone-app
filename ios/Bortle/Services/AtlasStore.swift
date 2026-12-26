import Foundation

enum AtlasError: LocalizedError {
    case outsideAtlas
    case unavailable

    var errorDescription: String? {
        switch self {
        case .outsideAtlas:
            return "The light pollution atlas only covers 65°S to 75°N, so there is no reading here."
        case .unavailable:
            return "Couldn't download the light pollution map. Check your connection and try again."
        }
    }
}

/// Downloads atlas tiles (about 100 KB each) and keeps them on the phone, so
/// areas you have already looked up work without signal.
actor AtlasStore {
    static let year = 2025
    private static let base = URL(string: "https://djlorenz.github.io/astronomy/binary_tiles/")!

    private var memory: [TileID: AtlasTile] = [:]
    private let folder: URL

    init() {
        folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("atlas-\(Self.year)", isDirectory: true)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    }

    func reading(at c: Coordinate) async throws -> SkyReading {
        guard let id = TileID(c) else { throw AtlasError.outsideAtlas }
        return try await tile(id).reading(at: c)
    }

    func tiles(_ ids: Set<TileID>) async throws -> [TileID: AtlasTile] {
        var out: [TileID: AtlasTile] = [:]
        for id in ids { out[id] = try await tile(id) }
        return out
    }

    private func tile(_ id: TileID) async throws -> AtlasTile {
        if let tile = memory[id] { return tile }
        let file = folder.appendingPathComponent(id.fileName)
        if let saved = try? Data(contentsOf: file), let tile = try? Self.decode(saved, id: id) {
            memory[id] = tile
            return tile
        }
        do {
            let url = Self.base.appendingPathComponent("\(Self.year)/\(id.fileName)")
            let (data, response) = try await URLSession.shared.data(from: url)
            guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw AtlasError.unavailable }
            let tile = try Self.decode(data, id: id)
            try? data.write(to: file, options: .atomic)
            memory[id] = tile
            return tile
        } catch {
            if Task.isCancelled { throw CancellationError() }
            throw AtlasError.unavailable
        }
    }

    private static func decode(_ data: Data, id: TileID) throws -> AtlasTile {
        // If the server ever labels the file as gzip, URLSession has already unzipped it.
        if data.count == AtlasTile.size * AtlasTile.size + 1 {
            return try AtlasTile(id: id, bytes: data)
        }
        let stream = try Gzip.deflateStream(in: data)
        // Apple's ".zlib" is a raw deflate stream with no header.
        let bytes = try (stream as NSData).decompressed(using: .zlib) as Data
        return try AtlasTile(id: id, bytes: bytes)
    }
}
