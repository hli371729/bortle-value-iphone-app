import Foundation

struct Coordinate: Hashable, Codable, Sendable {
    var latitude: Double
    var longitude: Double

    func distanceKm(to other: Coordinate) -> Double {
        let rad = Double.pi / 180
        let dLat = (other.latitude - latitude) * rad
        let dLon = (other.longitude - longitude) * rad
        let a = pow(sin(dLat / 2), 2)
            + cos(latitude * rad) * cos(other.latitude * rad) * pow(sin(dLon / 2), 2)
        return 2 * 6371 * asin(min(1, sqrt(a)))
    }

    /// Longitude wrapped into -180..<180.
    static func wrapLongitude(_ longitude: Double) -> Double {
        let m = (longitude + 180).truncatingRemainder(dividingBy: 360)
        return (m < 0 ? m + 360 : m) - 180
    }
}
