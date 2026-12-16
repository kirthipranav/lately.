import SwiftUI

struct Squircle<Content: View>: View {

    var cornerRadius: CGFloat
    var backgroundColor: Color
    var borderColor: Color
    var borderWidth: CGFloat

    @ViewBuilder var content: Content

    init(
        cornerRadius: CGFloat = 16,
        backgroundColor: Color = Theme.Colors.card,
        borderColor: Color = .clear,
        borderWidth: CGFloat = 0,
        @ViewBuilder content: () -> Content
    ) {
        self.cornerRadius = cornerRadius
        self.backgroundColor = backgroundColor
        self.borderColor = borderColor
        self.borderWidth = borderWidth
        self.content = content()
    }

    var body: some View {
        content
            .background(backgroundColor)
            .clipShape(RoundedRectangle(cornerRadius: cornerRadius))
            .overlay {
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .stroke(borderColor, lineWidth: borderWidth)
            }
    }
}
