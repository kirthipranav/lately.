import SwiftUI

struct UserProfileView: View {
    let username: String
    @State private var user: User?

    var body: some View {
        VStack(spacing: Theme.Spacing.m) {
            Avatar(user: user, size: 96)
            Text(username).font(Theme.Fonts.title)
            if let bio = user?.bio { Text(bio).foregroundStyle(Theme.Colors.textSecondary) }
        }
        .foregroundStyle(Theme.Colors.textPrimary)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Theme.Colors.background)
        .task { user = try? await APIClient.profile(username) }
    }
}
