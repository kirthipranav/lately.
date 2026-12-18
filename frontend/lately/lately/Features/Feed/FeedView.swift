import SwiftUI

struct FeedView: View {
    enum Scope: String, CaseIterable, Identifiable {
        case following = "Following", global = "Global"
        var id: Self { self }
        var subtitle: String { self == .following ? "YOUR FRIENDS, RIGHT NOW" : "EVERYONE, RIGHT NOW" }
    }

    @State private var model = FeedViewModel()
    @State private var scope = Scope.global   // switch to .following once the backend has a friends feed
    @State private var commentsPost: Post?

    var body: some View {
        NavigationStack {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 20) {
                    Text("lately.").font(FeedStyle.logo)
                    Divider()
                    scopeHeader
                    content
                }
                .padding(.horizontal, FeedStyle.margin)
            }
            .background(Theme.Colors.background)
            .foregroundStyle(Theme.Colors.textPrimary)
            .refreshable { await model.load() }
            .task { await model.load() }
            .toolbar(.hidden, for: .navigationBar)
            .navigationDestination(for: String.self) { UserProfileView(username: $0) }
            .sheet(item: $commentsPost) { CommentsSheet(postID: $0.id, model: model) }
        }
    }

    private var scopeHeader: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 16) {
                ForEach(Scope.allCases) { item in
                    Button(item.rawValue) { withAnimation(.snappy) { scope = item } }
                        .buttonStyle(.plain)
                        .font(FeedStyle.title)
                        .foregroundStyle(scope == item ? Theme.Colors.textPrimary : Theme.Colors.textSecondary)
                }
            }
            Text(scope.subtitle)
                .font(FeedStyle.eyebrow)
                .foregroundStyle(Theme.Colors.textSecondary)
        }
    }

    @ViewBuilder private var content: some View {
        if scope == .following {
            ContentUnavailableView("Following", systemImage: "person.2",
                                   description: Text("Posts from your friends will show up here."))
        } else if let error = model.error, model.posts.isEmpty {
            ContentUnavailableView("Couldn't load the feed", systemImage: "wifi.slash",
                                   description: Text(error))
        } else if model.posts.isEmpty && !model.isLoading {
            ContentUnavailableView("No posts yet", systemImage: "camera")
        } else {
            ForEach(model.posts) { post in
                PostCardView(post: post, model: model) { commentsPost = post }
                Divider()
            }
        }
    }
}
