import SwiftUI

@Observable
final class FeedViewModel {
    static let heart = "❤️"

    var posts: [Post] = []
    var emojis = ["❤️", "😂", "😍", "🔥", "😮", "👍", "😭", "💀", "🥹", "🙌", "👀", "🤩", "🫶", "👏", "💯"]
    var isLoading = false
    var error: String?
    var likedComments: Set<String> = []   // local only: the backend has no comment reactions yet
    private var loadedEmojis = false

    func load() async {
        isLoading = true
        defer { isLoading = false }
        do {
            posts = try await APIClient.posts()
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
        if !loadedEmojis, let options = try? await APIClient.reactionOptions(), !options.isEmpty {
            emojis = options   // the server's list wins over the fallback above
            loadedEmojis = true
        }
    }

    /// Tap the emoji you already chose to remove it, otherwise choose it
    func toggleReaction(_ emoji: String, on postID: String) async {
        guard let i = posts.firstIndex(where: { $0.id == postID }) else { return }
        let oldCounts = posts[i].reactionCounts, oldMine = posts[i].viewerReaction
        let target = oldMine == emoji ? nil : emoji
        apply(target, at: i)   // optimistic
        do {
            let result = try await APIClient.setReaction(target, postID: postID)
            if let j = posts.firstIndex(where: { $0.id == postID }) {
                posts[j].reactionCounts = result.reactionCounts
                posts[j].viewerReaction = result.viewerReaction
            }
        } catch {
            if let j = posts.firstIndex(where: { $0.id == postID }) {
                posts[j].reactionCounts = oldCounts
                posts[j].viewerReaction = oldMine
            }
        }
    }

    private func apply(_ emoji: String?, at i: Int) {
        var counts = posts[i].reactionCounts ?? [:]
        if let old = posts[i].viewerReaction { counts[old] = max(0, (counts[old] ?? 0) - 1) }
        if let emoji { counts[emoji, default: 0] += 1 }
        posts[i].reactionCounts = counts
        posts[i].viewerReaction = emoji
    }

    func addComment(_ text: String, to postID: String) async throws {
        let comment = try await APIClient.addComment(text, postID: postID)
        guard let i = posts.firstIndex(where: { $0.id == postID }) else { return }
        let all = (posts[i].comments ?? []) + [comment]
        posts[i].comments = all
        posts[i].commentCount = all.count
    }

    func toggleCommentLike(_ id: String) {
        if !likedComments.insert(id).inserted { likedComments.remove(id) }
    }
}
