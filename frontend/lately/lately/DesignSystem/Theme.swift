import SwiftUI

enum Theme {
    enum Colors {
        static let background = Color("BrandBackground")
        static let card = Color("BrandCard")
        static let textPrimary = Color("BrandTextPrimary")
        static let textSecondary = Color("BrandTextSecondary")
        static let border = Color("BrandBorder")
        static let accent = Color("BrandAccent")
        static let onAccent = Color("BrandOnAccent")
        static let onAccent2 = Color("BrandOnAccent2")
    }

    enum Spacing {
        static let xs: CGFloat = 4
        static let s: CGFloat = 8
        static let m: CGFloat = 16
        static let l: CGFloat = 24
        static let xl: CGFloat = 32
    }

    enum Radius {
        static let card: CGFloat = 16
        static let field: CGFloat = 16
    }

    // Text styles (not fixed sizes), so they scale with the user's text size setting.
    enum Fonts {
        static let title = Font.system(.title, design: .rounded).weight(.bold)
        static let headline = Font.system(.headline, design: .rounded)
        static let body = Font.system(.body, design: .rounded)
        static let caption = Font.system(.caption, design: .rounded)
        static let button = Font.system(.body, design: .rounded).weight(.semibold)
    }
}
