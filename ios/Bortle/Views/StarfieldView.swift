import SwiftUI

/// A sky that matches the reading: fewer stars and more glow as Bortle rises.
struct StarfieldView: View {
    /// 1 (pristine) to 9 (inner city).
    let bortle: Double

    private struct Star {
        let x, y, size, brightness: Double
    }

    /// Brightest first, so a brighter sky hides the faint ones.
    private static let stars: [Star] = {
        var rng = SeededGenerator(state: 42)
        return (0..<1100).map { i in
            let rank = Double(i) / 1100
            return Star(x: .random(in: 0...1, using: &rng),
                        y: .random(in: 0...1, using: &rng),
                        size: 0.5 + 1.3 * pow(1 - rank, 6),
                        brightness: 0.35 + 0.65 * pow(1 - rank, 3))
        }
    }()

    var body: some View {
        let pollution = min(1, max(0, (bortle - 1) / 8))
        let top = Color(red: 0.02 + 0.09 * pollution, green: 0.03 + 0.08 * pollution, blue: 0.09 + 0.08 * pollution)
        let horizon = Color(red: 0.05 + 0.33 * pollution, green: 0.07 + 0.17 * pollution, blue: 0.18 - 0.02 * pollution)
        ZStack {
            LinearGradient(colors: [top, horizon], startPoint: .top, endPoint: .bottom)
            Canvas { context, size in
                let visible = Int(1100 * pow(1 - pollution, 2.2)) + 12
                for star in Self.stars.prefix(visible) {
                    let rect = CGRect(x: star.x * size.width, y: star.y * size.height,
                                      width: star.size * 2, height: star.size * 2)
                    let fade = 1 - 0.6 * pollution * star.y
                    context.fill(Path(ellipseIn: rect), with: .color(.white.opacity(star.brightness * fade)))
                }
            }
        }
        .ignoresSafeArea()
        .accessibilityHidden(true)
    }
}

/// Repeatable random numbers (SplitMix64), so stars don't jump around.
private struct SeededGenerator: RandomNumberGenerator {
    var state: UInt64

    mutating func next() -> UInt64 {
        state &+= 0x9E37_79B9_7F4A_7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
        z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
        return z ^ (z >> 31)
    }
}
