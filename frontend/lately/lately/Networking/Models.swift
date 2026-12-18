import Foundation

struct User: Decodable, Identifiable {
    let id: String
    let username: String
    let displayName, avatarUrl, bio: String?
    let friendCount: Int?
    let friendshipStatus: String?   // self, none, pending_sent, pending_received, accepted

    enum CodingKeys: String, CodingKey {
        case id = "_id"
        case username, displayName, avatarUrl, bio, friendCount, friendshipStatus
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
    let content: String?
    let frontImageUrl, backImageUrl: String?
    let author: User?
    let createdAt: Date
    var comments: [Comment]?
    var commentCount: Int?
    var canInteract: Bool?
    var reactionCounts: [String: Int]?
    var viewerReaction: String?

    var caption: String { content ?? "" }
    var canReact: Bool { canInteract ?? true }

    enum CodingKeys: String, CodingKey {
        case id = "_id"
        case content, frontImageUrl, backImageUrl, author, createdAt
        case comments, commentCount, canInteract, reactionCounts, viewerReaction
    }
}

struct Reaction: Decodable {
    let reactionCounts: [String: Int]
    let viewerReaction: String?
}
