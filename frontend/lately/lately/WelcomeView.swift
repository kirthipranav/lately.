import SwiftUI
import Combine

struct WelcomeView: View {
    
    @State private var showSignUp = false
    @State private var showLogIn = false
    
    var body: some View {
        ZStack(alignment: .top) {
            
            // Logo positioned independently at the top
            VStack {
                latelyLogo()
                Spacer()
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            
            
            // Main text content
            VStack(spacing: 5) {
                
                Text("A little less perfect.")
                    .font(.system(size: 19, design: .rounded))
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, Theme.Spacing.l)
                    .foregroundStyle(Theme.Colors.textSecondary)
                
                Text("A lot more\nreal.")
                    .font(.system(size: 50, weight: .bold, design: .rounded))
                    .foregroundStyle(Theme.Colors.textPrimary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, Theme.Spacing.l)
                
                Text("One moment everyday.\nThe good stuff happens in between.")
                    .font(.system(size: 22, design: .rounded))
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, Theme.Spacing.l)
                    .foregroundStyle(Theme.Colors.textSecondary)
            }
            .padding(.top, 100)
            
            VStack {
                ZStack(alignment: .topLeading) {
                    
                    // Back image
                    Squircle(
                        cornerRadius: 14,
                        backgroundColor: Theme.Colors.background,
                        borderColor: Theme.Colors.background,
                        borderWidth: 3
                    ) {
                        Image("WelcomeImageBack")
                            .resizable()
                            .scaledToFill()
                            .frame(width: 270, height: 225)
                            .clipped()
                    }
                    .offset(x: -45)
                    
                    // Front image
                    Squircle(
                        cornerRadius: 14,
                        backgroundColor: Theme.Colors.background,
                        borderColor: Theme.Colors.background,
                        borderWidth: 3
                    ) {
                        Image("WelcomeImageFront")
                            .resizable()
                            .scaledToFill()
                            .frame(width: 111, height: 143)
                            .clipped()
                    }
                    .offset(x: 170, y: 25)
                }
                .padding(.top, 330)
            }
            VStack(spacing: 15) {

                // Create Account button
                Button {
                    showSignUp = true
                } label: {
                    HStack {
                        Spacer()

                        Text("Create Account")
                            .font(Theme.Fonts.button)

                        Spacer()
                    }
                    .foregroundStyle(Theme.Colors.onAccent)
                    .padding(Theme.Spacing.m)
                }
                .buttonStyle(.glassProminent)
                .tint(Theme.Colors.onAccent2)

                // Log in button
                Button {
                    showLogIn = true
                } label: {
                    HStack {
                        Spacer()

                        Text("Log in")
                            .font(Theme.Fonts.button)

                        Spacer()
                    }
                    .foregroundStyle(Theme.Colors.onAccent2)
                    .padding(Theme.Spacing.m)
                }
                .buttonStyle(.glassProminent)
                .tint(Theme.Colors.onAccent)
            }
            .padding(.horizontal, Theme.Spacing.l)
            .padding(.top, 600)
        }
        .background(Theme.Colors.background.ignoresSafeArea())
        
        .navigationDestination(isPresented: $showSignUp) {
            SignUpView()
        }
        .navigationDestination(isPresented: $showLogIn) {
            LogInView()
        }
    }
}

            

#Preview {
    WelcomeView()
}
