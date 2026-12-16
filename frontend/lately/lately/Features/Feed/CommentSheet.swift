import SwiftUI

struct CommentsSheet: View {
    let postID: String
    let model: FeedViewModel
    @State private var draft = ""
    @State private var sending = false
    @State private var error: String?
    @FocusState private var typing: Bool

    private var comments: [Comment] { model.posts.first { $0.id == postID }?.comments ?? [] }
    private var trimmed: String { draft.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        NavigationStack {
            List(comments) { row($0) }
                .listStyle(.plain)
                .overlay {
                    if comments.isEmpty {
                        ContentUnavailableView("No comments yet", systemImage: "bubble")
                    }
                }
                .navigationTitle("Comments")
                .navigationBarTitleDisplayMode(.inline)
                .safeAreaInset(edge: .bottom) { inputBar }
        }
        .presentationDetents([.fraction(0.7), .large])
        .presentationDragIndicator(.visible)
    }

    private func row(_ comment: Comment) -> some View {
        let liked = model.likedComments.contains(comment.id)
        let name = comment.author?.username ?? "unknown"
        return HStack(alignment: .top, spacing: Theme.Spacing.m) {
            Avatar(user: comment.author, size: 40)
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text(name).font(Theme.Fonts.headline)
                    Text(comment.createdAt, format: .relative(presentation: .numeric, unitsStyle: .abbreviated))
                        .font(Theme.Fonts.caption).foregroundStyle(Theme.Colors.textSecondary)
                }
                Text(comment.content).font(Theme.Fonts.body)
                Button("Reply") { draft = "@\(name) "; typing = true }
                    .font(Theme.Fonts.caption).foregroundStyle(Theme.Colors.textSecondary)
            }
            Spacer()
            Button { model.toggleCommentLike(comment.id) } label: {
                Image(systemName: liked ? "heart.fill" : "heart")
                    .foregroundStyle(liked ? .red : Theme.Colors.textSecondary)
                    .symbolEffect(.bounce, value: liked)
            }
            .accessibilityLabel("React to comment")
        }
        .buttonStyle(.borderless)
        .listRowSeparator(.hidden)
        .listRowBackground(Theme.Colors.background)
    }

    private var inputBar: some View {
        VStack(alignment: .leading, spacing: 6) {
            if let error { Text(error).font(Theme.Fonts.caption).foregroundStyle(.red) }
            HStack(spacing: 10) {
                TextField("Add a comment…", text: $draft, axis: .vertical)
                    .lineLimit(1...4)
                    .focused($typing)
                    .padding(.horizontal, 16).padding(.vertical, 10)
                    .glassEffect()
                Button("Send", systemImage: "arrow.up", action: send)
                    .labelStyle(.iconOnly)
                    .buttonStyle(.glassProminent)
                    .buttonBorderShape(.circle)
                    .tint(Theme.Colors.textPrimary)
                    .foregroundStyle(Theme.Colors.background)
                    .disabled(trimmed.isEmpty || sending)
            }
        }
        .padding()
    }

    private func send() {
        let text = String(trimmed.prefix(300)) // backend limit
        sending = true
        Task {
            do {
                try await model.addComment(text, to: postID)
                draft = ""
                error = nil
            } catch {
                self.error = error.localizedDescription
            }
            sending = false
        }
    }
}