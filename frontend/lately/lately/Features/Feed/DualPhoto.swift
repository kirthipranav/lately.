import SwiftUI

struct DualPhoto: View {
    let main: String?     // back camera
    let small: String?    // front camera
    @State private var swapped = false
    @State private var frontGrows = true   // which photo the last tap made bigger

    var body: some View {
        Group {
            if let small {
                SwapPhotos(progress: swapped ? 1 : 0, frontGrows: frontGrows, back: main, front: small) {
                    frontGrows = !swapped
                    withAnimation(.smooth(duration: 0.45)) { swapped.toggle() }
                }
            } else {
                AuthImage(path: main)
                    .clipShape(.rect(cornerRadius: FeedStyle.photoRadius, style: .continuous))
            }
        }
        .aspectRatio(FeedStyle.photoRatio, contentMode: .fit)
        .sensoryFeedback(.impact(weight: .light), trigger: swapped)
    }
}

/// progress 0 = back photo is big, 1 = front photo is big.
/// Conforms to Animatable so every frame of the animation is laid out by hand.
private struct SwapPhotos: View, Animatable {
    var progress: Double
    let frontGrows: Bool
    let back: String?
    let front: String?
    let onSwap: () -> Void

    var animatableData: Double {
        get { progress }
        set { progress = newValue }
    }

    var body: some View {
        GeometryReader { geo in
            // 0...1 for whichever photo was tapped and is growing
            let q = frontGrows ? progress : 1 - progress
            ZStack {
                tile(back, small: progress, grower: !frontGrows, q: q, size: geo.size)
                tile(front, small: 1 - progress, grower: frontGrows, q: q, size: geo.size)
            }
        }
    }

    /// `small`: 0 = full size, 1 = corner inset
    private func tile(_ path: String?, small s: Double, grower: Bool, q: Double, size: CGSize) -> some View {
        let w = lerp(size.width, size.width * FeedStyle.insetWidth, s)
        let h = lerp(size.height, size.height * FeedStyle.insetHeight, s)
        let pad = FeedStyle.insetPadding
        let x = lerp(size.width / 2, size.width - pad - size.width * FeedStyle.insetWidth / 2, s)
        let y = lerp(size.height / 2, pad + size.height * FeedStyle.insetHeight / 2, s)
        let shape = RoundedRectangle(cornerRadius: lerp(FeedStyle.photoRadius, FeedStyle.insetRadius, s),
                                     style: .continuous)
        // The tapped photo stays on top while it grows. The other one slides under it,
        // then fades in on top as the corner inset once it's hidden.
        let lateTop = !grower && q >= 0.8
        return AuthImage(path: path)
            .frame(width: w, height: h)
            .clipShape(shape)
            .overlay { shape.stroke(Theme.Colors.background, lineWidth: FeedStyle.insetBorder * s) }
            .opacity(grower || q < 0.8 ? 1 : (q - 0.8) / 0.2)
            .position(x: x, y: y)
            .zIndex(grower ? 1 : (lateTop ? 2 : 0))
            .onTapGesture { if s > 0.5 { onSwap() } }
    }

    private func lerp(_ a: CGFloat, _ b: CGFloat, _ t: Double) -> CGFloat { a + (b - a) * CGFloat(t) }
}
