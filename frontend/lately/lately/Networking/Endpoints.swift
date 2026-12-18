import Foundation

private struct Empty: Decodable {}
private struct PostsResponse: Decodable { let posts: [Post] }
private struct CommentResponse: Decodable { let comment: Comment }
private struct ProfileResponse: Decodable { let user: User }
private struct EmojiResponse: Decodable { let emojis: [String] }

extension APIClient {
    private static func json<V: Encodable>(_ values: [String: V]) throws -> Data {
        try JSONEncoder().encode(values)
    }

    // MARK: Auth
    static func login(email: String, password: String) async throws {
        let _: Empty = try await send("POST", "tokens", body: json(["email": email, "password": password]))
    }

    static func signUp(email: String, password: String, username: String) async throws {
        let _: Empty = try await send("POST", "users", body: json(
            ["email": email, "password": password, "username": username]))
    }

    // MARK: Posts
    static func posts() async throws -> [Post] {
        let response: PostsResponse = try await send("GET", "posts")
        return response.posts
    }

    /// Both photos must be JPEG data (max 5 MB each). Used by the camera flow.
    static func createPost(caption: String, front: Data, back: Data) async throws {
        let boundary = UUID().uuidString
        var body = Data()
        func text(_ name: String, _ value: String) {
            body.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"\r\n\r\n\(value)\r\n".utf8))
        }
        func file(_ name: String, _ data: Data) {
            body.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"; filename=\"\(name).jpg\"\r\nContent-Type: image/jpeg\r\n\r\n".utf8))
            body.append(data)
            body.append(Data("\r\n".utf8))
        }
        text("caption", caption)
        file("frontImage", front)
        file("backImage", back)
        body.append(Data("--\(boundary)--\r\n".utf8))
        let _: Empty = try await send("POST", "posts", body: body,
                                      contentType: "multipart/form-data; boundary=\(boundary)")
    }

    /// Post photos are private, so they need the login token
    static func imageData(_ path: String) async throws -> Data {
        guard let url = imageURL(path) else { throw APIError(message: "Invalid image address") }
        var request = URLRequest(url: url)
        if let token = Session.shared.token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let status = (response as? HTTPURLResponse)?.statusCode, (200..<300).contains(status) else {
            throw APIError(message: "Image unavailable")
        }
        return data
    }

    // MARK: Reactions
    static func reactionOptions() async throws -> [String] {
        let response: EmojiResponse = try await send("GET", "reactions/options")
        return response.emojis
    }

    /// Pass nil to remove your reaction
    static func setReaction(_ emoji: String?, postID: String) async throws -> Reaction {
        let path = "posts/\(try segment(postID))/reactions"
        if let emoji { return try await send("PUT", path, body: json(["emoji": emoji])) }
        return try await send("DELETE", path)
    }

    // MARK: Comments
    static func addComment(_ text: String, postID: String) async throws -> Comment {
        let response: CommentResponse = try await send(
            "POST", "posts/\(try segment(postID))/comments", body: json(["content": text]))
        return response.comment
    }

    // MARK: Users
    static func profile(_ username: String) async throws -> User {
        let response: ProfileResponse = try await send("GET", "users/\(try segment(username))")
        return response.user
    }

    static func userPosts(_ username: String) async throws -> [Post] {
        let response: PostsResponse = try await send("GET", "users/\(try segment(username))/posts")
        return response.posts
    }
}
