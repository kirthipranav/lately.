import SwiftUI

struct FeedView: View {
    enum Scope: String, CaseIterable { case global = "Global", following = "Following" }

    @State private var model = FeedViewModel()
    @State private var scope = Scope.global
    @State private var commentsPost: Post?

    var body: some View {
        NavigationStack {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: Theme.Spacing.l) {
                    Picker("Feed", selection: $scope) {
                        ForEach(Scope.allCases, id: \.self) { Text($0.rawValue) }
                    }
                    .pickerStyle(.segmented)
                    content
                }
                .padding(.horizontal, Theme.Spacing.m)
            }
            .foregroundStyle(Theme.Colors.textPrimary)
            .background(Theme.Colors.background)
            .refreshable { await model.load() }
            .task { await model.load() }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Text("lately.").font(Theme.Fonts.title)
                }
                .sharedBackgroundVisibility(.hidden)
            }
            .navigationBarTitleDisplayMode(.inline)
            .navigationDestination(for: String.self) { UserProfileView(username: $0) }
            .sheet(item: $commentsPost) { CommentsSheet(postID: $0.id, model: model) }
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