import SwiftUI

private let imageCache = NSCache<NSString, UIImage>()

/// Loads a post photo, sending the login token. Shows a lock if it isn't available to you.
struct AuthImage: View {
    let path: String?
    @State private var image: UIImage?
    @State private var failed = false

    var body: some View {
        Theme.Colors.card
            .overlay {
                if let image {
                    Image(uiImage: image).resizable().scaledToFill()
                } else if failed {
                    Image(systemName: "lock.fill").foregroundStyle(Theme.Colors.textSecondary)
                } else {
                    ProgressView()
                }
            }
            .clipped()
            .task(id: path) { await load() }
    }

    private func load() async {
        guard let path else { failed = true; return }
        if let cached = imageCache.object(forKey: path as NSString) { image = cached; return }
        do {
            let data = try await APIClient.imageData(path)
            guard let decoded = UIImage(data: data) else { throw APIError(message: "Bad image") }
            imageCache.setObject(decoded, forKey: path as NSString)
            image = decoded
        } catch {
            if !Task.isCancelled { failed = true }
        }
    }
}
