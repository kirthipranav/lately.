import SwiftUI

/// Profile picture. The backend always sends a URL (a default image if none uploaded).
struct Avatar: View {
    let user: User?
    var size: CGFloat = 44

    var body: some View {
        AsyncImage(url: APIClient.imageURL(user?.avatarUrl)) { phase in
            if let image = phase.image {
                image.resizable().scaledToFill()
            } else {
                Image(systemName: "person.fill").foregroundStyle(Theme.Colors.textSecondary)
            }
        }
        .frame(width: size, height: size)
        .background(Theme.Colors.card)
        .clipShape(.circle)
    }
}