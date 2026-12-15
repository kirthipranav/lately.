import Foundation

struct APIError: LocalizedError {
    let message: String
    var errorDescription: String? { message }
}

enum APIClient {
    private struct Meta: Decodable {
        let token, message, err: String?
    }

    static func send<T: Decodable>(_ method: String, _ path: String, body: Data? = nil, contentType: String = "application/json") async throws -> T {
        var request = URLRequest(url: Config.baseURL.appending(path: path))
        request.httpMethod = method
        request.httpBody = body
        if body != nil { request.setValue(contentType, forHTTPHeaderField: "Content-Type") }
        let sentToken = Session.shared.token
        if let sentToken { request.setValue("Bearer \(sentToken)", forHTTPHeaderField: "Authorization") }

        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        let meta = try? JSONDecoder().decode(Meta.self, from: data)

        guard (200..<300).contains(status) else {
            #if DEBUG
            print("API \(method) \(path) -> \(status)\n\(String(decoding: data, as: UTF8.self))")
            #endif
            if status == 401, sentToken != nil { Session.shared.token = nil }
            throw APIError(message: meta?.message ?? meta?.err ?? "Request failed (\(status))")
        }
        // The backend sends a fresh token with most responses
        if let new = meta?.token, Session.shared.token == sentToken { Session.shared.token = new }

        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { decoder in
            let text = try decoder.singleValueContainer().decode(String.self)
            return try Date(text, strategy: Date.ISO8601FormatStyle(includingFractionalSeconds: true))
        }
        do {
            return try decoder.decode(T.self, from: data)
        } catch {
            #if DEBUG
            print("Decode failed for \(method) \(path): \(error)\n\(String(decoding: data, as: UTF8.self))")
            #endif
            throw APIError(message: "Unexpected response from the server")
        }
    }

    /// Turns "/uploads/abc.jpg" into a full URL
    static func imageURL(_ path: String?) -> URL? {
        guard let path else { return nil }
        return path.hasPrefix("http") ? URL(string: path) : Config.baseURL.appending(path: path)
    }
}