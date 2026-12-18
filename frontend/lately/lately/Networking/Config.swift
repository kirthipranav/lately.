import Foundation

enum Config {
    #if targetEnvironment(simulator)
    static let baseURL = URL(string: "http://localhost:3000")!
    #else
    static let baseURL = URL(string:"http://18.132.52.116:5001")!
    #endif
}
