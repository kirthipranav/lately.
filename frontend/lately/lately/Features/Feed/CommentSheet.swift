import SwiftUI

struct CommentsSheet: View {
    let postID: String
    let model: FeedViewModel
    @State private var draft = ""
    @State private var sending = false
    @State private var error: String?
    @FocusState private var typing: Bool

    private struct Row {
        let comment: Comment
        let isReply: Bool
    }

    private var post: Post? { model.posts.first { $0.id == postID } }
    private var comments: [Comment] { post?.comments ?? [] }
    private var trimmed: String { draft.trimmingCharacters(in: .whitespacesAndNewlines) }

    /// The backend has no reply field yet, so a comment starting with "@username"
    /// is shown as a reply, tucked under that person's comment.
    private var rows: [Row] {
        var result: [Row] = []
        for comment in comments {
            if let name = Self.mention(in: comment.content),
               let hit = result.lastIndex(where: { $0.comment.author?.username == name }),
               let root = result[...hit].lastIndex(where: { !$0.isReply }) {
                var at = root + 1
                while at < result.count && result[at].isReply { at += 1 }
                result.insert(Row(comment: comment, isReply: true), at: at)
            } else {
                result.append(Row(comment: comment, isReply: false))
            }
        }
        return result
    }

    private static func mention(in text: String) -> String? {
        guard text.hasPrefix("@") else { return nil }
        let name = text.dropFirst().prefix { !$0.isWhitespace }
        return name.isEmpty ? nil : String(name)
    }

    var body: some View {
        NavigationStack {
            List(rows, id: \.comment.id) { row($0) }
                .listStyle(.plain)
                .scrollContentBackground(.hidden)
                .overlay {
                    if comments.isEmpty { ContentUnavailableView("No comments yet", systemImage: "bubble") }
                }
                .navigationTitle("Comments")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .topBarTrailing) {
                        Text("\(comments.count)").foregroundStyle(Theme.Colors.textSecondary)
                    }
                }
                .safeAreaInset(edge: .bottom) { if post?.canReact ?? true { inputBar } }
        }
        .background(Theme.Colors.background)
        .presentationDetents([.fraction(0.7), .large])
        .presentationDragIndicator(.visible)
        .presentationCornerRadius(28)
    }

    private func row(_ item: Row) -> some View {
        let comment = item.comment
        let liked = model.likedComments.contains(comment.id)
        let name = comment.author?.username ?? "unknown"
        return HStack(alignment: .top, spacing: 12) {
            Avatar(user: comment.author, size: item.isReply ? 30 : 40)
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text(name).font(FeedStyle.name)
                    Spacer()
                    Text(comment.createdAt.shortAgo).font(.caption).foregroundStyle(Theme.Colors.textSecondary)
                }
                commentText(comment.content).font(FeedStyle.body)
                Button("Reply") { draft = "@\(name) "; typing = true }
                    .font(.footnote).foregroundStyle(Theme.Colors.textSecondary)
            }
            Button { model.toggleCommentLike(comment.id) } label: {
                VStack(spacing: 2) {
                    Image(systemName: liked ? "heart.fill" : "heart")
                        .foregroundStyle(liked ? .red : Theme.Colors.textSecondary)
                        .symbolEffect(.bounce, value: liked)
                    // Only your own like for now: the backend has no comment reactions yet
                    Text("\(liked ? 1 : 0)")
                        .font(.caption2)
                        .contentTransition(.numericText())
                        .opacity(liked ? 1 : 0)
                }
                .animation(.snappy, value: liked)
            }
            .accessibilityLabel("Like comment")
        }
        .padding(.leading, item.isReply ? 52 : 0)
        .buttonStyle(.borderless)
        .listRowSeparator(.hidden)
        .listRowBackground(Theme.Colors.background)
    }

    private func commentText(_ content: String) -> Text {
        guard let name = Self.mention(in: content) else { return Text(content) }
        let rest = String(content.dropFirst(name.count + 1))
        return Text("\(Text("@\(name)").fontWeight(.semibold))\(rest)")
    }

    private var inputBar: some View {
        VStack(alignment: .leading, spacing: 6) {
            if let error { Text(error).font(.caption).foregroundStyle(.red) }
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
        let text = String(trimmed.prefix(300))   // backend limit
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
