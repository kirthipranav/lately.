import SwiftUI

struct latelyLogo: View {
    var body: some View {
        VStack {
            HStack {
                Text("lately.")
                    .font(.system(size: 35, weight: .bold, design: .default))
                    .foregroundStyle(Theme.Colors.textPrimary)
                
                Spacer()
                
            }
            .padding(.leading, 26)
            .padding(.top, 26)
        }
    }
}
