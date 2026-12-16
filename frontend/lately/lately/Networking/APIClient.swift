import Foundation

struct APIError: LocalizedError {
    let message: String
    var errorDescription: String? { message }
}

enum APIClient {
    private struct Meta: Decodable {
        let token, message, err: String?
    }

    /// `path` must already be percent-encoded: build dynamic parts with `segment(_:)`.
    static func send<T: Decodable>(_ method: String, _ path: String, body: Data? = nil,
                                   contentType: String = "application/json") async throws -> T {
        var components = URLComponents(url: Config.baseURL, resolvingAgainstBaseURL: false)
        components?.percentEncodedPath = "/" + path
        guard let url = components?.url else { throw APIError(message: "Invalid URL") }

        var request = URLRequest(url: url)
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
            try parseDate(try decoder.singleValueContainer().decode(String.self))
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

    /// ISO 8601 with or without fractional seconds
    private static func parseDate(_ text: String) throws -> Date {
        if let date = try? Date(text, strategy: Date.ISO8601FormatStyle(includingFractionalSeconds: true)) {
            return date
        }
        return try Date(text, strategy: Date.ISO8601FormatStyle())
    }

    /// Percent-encodes one path component, including "/" and "?"
    static func segment(_ value: String) throws -> String {
        let allowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-._~"))
        guard let encoded = value.addingPercentEncoding(withAllowedCharacters: allowed), !encoded.isEmpty else {
            throw APIError(message: "Invalid value in request")
        }
        return encoded
    }

    /// Turns "/uploads/abc.jpg" into a full URL
    static func imageURL(_ path: String?) -> URL? {
        guard let path else { return nil }
        return path.hasPrefix("http") ? URL(string: path) : Config.baseURL.appending(path: path)
    }
}