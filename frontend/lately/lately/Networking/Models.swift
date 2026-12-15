import Foundation

struct User: Decodable, Identifiable {
    let id: String
    let username: String
    let displayName, avatar, avatarUrl, bio: String?
    let followerCount, followingCount: Int?
    let followedByMe: Bool?

    enum CodingKeys: String, CodingKey {
        case id = "_id"
        case username, displayName, avatar, avatarUrl, bio, followerCount, followingCount, followedByMe
    }
}

struct Comment: Decodable, Identifiable {
    let id: String
    let content: String
    let author: User?
    let createdAt: Date

    enum CodingKeys: String, CodingKey {
        case id = "_id"
        case content, author, createdAt
    }
}


struct Post: Decodable, Identifiable {
    let id: String
    let content: String
    let imageUrl: String?
    let author: User?
    let createdAt: Date
    var comments: [Comment]?
    // When the backend adds likes, add e.g. `var likeCount: Int?` here

    enum CodingKeys: String, CodingKey {
        case id = "_id"
        case content, imageUrl, author, createdAt, comments
    }
}