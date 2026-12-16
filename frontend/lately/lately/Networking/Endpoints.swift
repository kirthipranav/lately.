import Foundation

private struct Empty: Decodable {}
private struct PostsResponse: Decodable { let posts: [Post] }
private struct CommentResponse: Decodable { let comment: Comment }
private struct ProfileResponse: Decodable { let user: User }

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

    /// `extra` takes any other form fields the backend adds later
    static func createPost(content: String, extra: [String: String] = [:], jpeg: Data? = nil) async throws {
        let boundary = UUID().uuidString
        var body = Data()
        for (name, value) in extra.merging(["content": content], uniquingKeysWith: { $1 }) {
            body.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"\r\n\r\n\(value)\r\n".utf8))
        }
        if let jpeg {
            body.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"image\"; filename=\"photo.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n".utf8))
            body.append(jpeg)
            body.append(Data("\r\n".utf8))
        }
        body.append(Data("--\(boundary)--\r\n".utf8))
        let _: Empty = try await send("POST", "posts", body: body,
                                      contentType: "multipart/form-data; boundary=\(boundary)")
    }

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

    static func setFollow(_ on: Bool, userID: String) async throws {
        let _: Empty = try await send(on ? "POST" : "DELETE", "users/\(try segment(userID))/follow")
    }
}