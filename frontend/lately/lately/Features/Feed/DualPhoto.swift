import SwiftUI

/// Main photo plus an optional small one. Tap the small one to swap them.
struct DualPhoto: View {
    let main: String?
    let small: String?
    @State private var swapped = false

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .topTrailing) {
                shot(main, isSmall: swapped, in: geo.size)
                if let small { shot(small, isSmall: !swapped, in: geo.size) }
            }
        }
        .aspectRatio(1.13, contentMode: .fit)
        .sensoryFeedback(.impact(weight: .light), trigger: swapped)
    }

    private func shot(_ path: String?, isSmall: Bool, in size: CGSize) -> some View {
        let shape = RoundedRectangle(cornerRadius: isSmall ? 14 : Theme.Radius.card + 4, style: .continuous)
        return AsyncImage(url: APIClient.imageURL(path)) { phase in
            if let image = phase.image {
                image.resizable().scaledToFill()
            } else {
                Theme.Colors.card.overlay {
                    Image(systemName: "photo").foregroundStyle(Theme.Colors.textSecondary)
                }
            }
        }
        .frame(width: isSmall ? size.width * 0.29 : size.width,
               height: isSmall ? size.height * 0.41 : size.height)
        .clipShape(shape)
        .overlay { if isSmall { shape.stroke(Theme.Colors.background, lineWidth: 3) } }
        .contentShape(shape)
        .padding(isSmall ? 12 : 0)
        .zIndex(isSmall ? 1 : 0)
        .onTapGesture {
            guard isSmall else { return }
            withAnimation(.spring(duration: 0.4, bounce: 0.2)) { swapped.toggle() }
        }
    }
}