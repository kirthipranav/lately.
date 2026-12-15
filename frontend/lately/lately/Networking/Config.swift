import Foundation

enum Config {
    #if targetEnvironment(simulator)
    static let baseURL = URL(string: "http://localhost:3000")!
    #else
    // Real phone: use your Mac's IP address (System Settings > Wi-Fi > Details)
    static let baseURL = URL(string: "http://YOUR-MAC-IP:3000")! // Replace YOUR-MAC-IP with your Mac's IP address
    #endif
}