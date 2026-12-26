import Foundation

/// Modelled sky brightness at one spot, straight up.
struct SkyReading: Hashable, Sendable {
    /// Artificial brightness divided by natural brightness. 0 is a pristine sky.
    let ratio: Double

    init(ratio: Double) {
        self.ratio = max(0, ratio)
    }

    /// Magnitudes per square arcsecond, taking 22.0 as the natural sky.
    var magnitude: Double { 22 - 2.5 * log10(1 + ratio) }

    /// Estimated Bortle on a continuous scale. Class 5 covers 4.5 to 5.5.
    var bortle: Double { BortleScale.value(forRatio: ratio) }

    var bortleClass: BortleClass { BortleClass.all[BortleScale.classNumber(forRatio: ratio) - 1] }
}

/// Converts zenith brightness to an estimated Bortle class.
///
/// Classes 1 to 3 use the thresholds most light pollution sites use. From class 4
/// up, those sites tend to read one class too dark: in the US National Park Service
/// observations compared by David Lorenz (djlorenz.github.io/astronomy/lp/bortle.html),
/// ratios of 1–3 were most often Bortle 5, not 4, and 3–9 most often Bortle 6, not 5.
/// The thresholds here follow that comparison. There was too little data to
/// calibrate classes 7 to 9, which simply continue the same steps.
enum BortleScale {
    /// Upper ratio limit of classes 1 to 8.
    static let limits: [Double] = [0.01, 0.11, 0.33, 1, 3, 9, 27, 46.77]

    static func classNumber(forRatio ratio: Double) -> Int {
        (limits.firstIndex { ratio < $0 } ?? limits.count) + 1
    }

    static func value(forRatio ratio: Double) -> Double {
        let n = classNumber(forRatio: ratio)
        switch n {
        case 1:
            return 1 + 0.5 * max(0, ratio) / limits[0]
        case 9:
            return min(9, 8.5 + 0.5 * log(ratio / limits[7]) / log(3.0.squareRoot()))
        default:
            let low = limits[n - 2], high = limits[n - 1]
            return Double(n) - 0.5 + log(ratio / low) / log(high / low)
        }
    }
}

struct BortleClass: Identifiable, Hashable, Sendable {
    let number: Int
    let name: String
    /// What a dark-adapted eye sees on a clear, moonless night.
    let look: String

    var id: Int { number }

    static let all: [BortleClass] = [
        .init(number: 1, name: "Excellent dark sky",
              look: "The Milky Way casts faint shadows. Trees and gear around you are nearly invisible."),
        .init(number: 2, name: "Truly dark sky",
              look: "The summer Milky Way shows lots of structure. Clouds look like dark holes in the stars."),
        .init(number: 3, name: "Rural sky",
              look: "The Milky Way still looks complex. There is a little glow low on the horizon."),
        .init(number: 4, name: "Rural/suburban sky",
              look: "The Milky Way is clear overhead but lacks detail. Domes of light sit over nearby towns."),
        .init(number: 5, name: "Suburban sky",
              look: "The Milky Way is weak overhead and gone near the horizon. Clouds are brighter than the sky."),
        .init(number: 6, name: "Bright suburban sky",
              look: "The Milky Way shows only faintly straight up. The lowest part of the sky glows grayish white."),
        .init(number: 7, name: "Suburban/urban sky",
              look: "The Milky Way is invisible or nearly so. The whole sky has a grayish tint."),
        .init(number: 8, name: "City sky",
              look: "The sky glows gray or orange. Some stars in familiar constellations are missing."),
        .init(number: 9, name: "Inner-city sky",
              look: "The whole sky is bright. Little beyond the Moon, planets and brightest stars is visible."),
    ]
}
