import SwiftUI

@Observable
final class FeedViewModel {
    var posts: [Post] = []
    var isLoading = false
    var error: String?

    // Local only until the backend supports reactions
    var likedPosts: Set<String> = []
    var likedComments: Set<String> = []

    func load() async {
        isLoading = true
        defer { isLoading = false }
        do {
            posts = try await APIClient.posts()
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    func toggleLike(_ id: String) {
        if !likedPosts.insert(id).inserted { likedPosts.remove(id) }
    }

    func react(_ id: String) { likedPosts.insert(id) }

    func toggleCommentLike(_ id: String) {
        if !likedComments.insert(id).inserted { likedComments.remove(id) }
    }

    func addComment(_ text: String, to postID: String) async throws {
        let comment = try await APIClient.addComment(text, postID: postID)
        guard let i = posts.firstIndex(where: { $0.id == postID }) else { return }
        posts[i].comments = (posts[i].comments ?? []) + [comment]
    }
}