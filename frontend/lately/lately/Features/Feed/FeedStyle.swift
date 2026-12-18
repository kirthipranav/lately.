import SwiftUI

/// Feed look, estimated from the Figma screenshots.
/// When the new design tokens land, point these at them: nothing else needs changing.
enum FeedStyle {
    static let margin: CGFloat = 30
    static let avatar: CGFloat = 38
    static let photoRatio: CGFloat = 1.13
    static let photoRadius: CGFloat = 20
    static let insetRadius: CGFloat = 12
    static let insetWidth: CGFloat = 0.29     // fraction of the photo
    static let insetHeight: CGFloat = 0.41
    static let insetPadding: CGFloat = 12
    static let insetBorder: CGFloat = 2.5

    static let logo = Font.system(size: 32, weight: .bold)
    static let title = Font.system(size: 30, weight: .bold)
    static let eyebrow = Font.system(.caption).weight(.semibold)
    static let name = Font.system(.headline)
    static let body = Font.system(.body)
    static let meta = Font.system(.subheadline)
}

extension Date {
    var shortAgo: String {
        let s = Int(-timeIntervalSinceNow)
        switch s {
        case ..<60: return "now"
        case ..<3600: return "\(s / 60) min ago"
        case ..<86400: return "\(s / 3600) h ago"
        default: return "\(s / 86400) d ago"
        }
    }
}
