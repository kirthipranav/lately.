
import SwiftUI
import Combine

struct LogInView: View {

    @State private var email = ""
    @State private var password = ""
    @State private var isPasswordVisible = false
    @State private var message = ""
    @State private var isLoading = false

    
    var body: some View {
        
        // Welcome text
        VStack {
            HStack {
                Spacer()

                Text("WELCOME BACK")
                    .font(.system(size: 13, weight: .medium, design: .rounded))
                    .foregroundStyle(Theme.Colors.textSecondary)
            }
            .padding(.horizontal, Theme.Spacing.l)
        }
        
        ZStack(alignment: .top) {

            // Heading, subtitle, email and password
            VStack(spacing: 30) {

                // Heading and subtitle
                VStack(spacing: 10) {
                    Text("Good to see\nyou again")
                        .font(.system(size: 40, weight: .bold, design: .rounded))
                        .foregroundStyle(Theme.Colors.textPrimary)
                        .frame(maxWidth: .infinity, alignment: .leading)

                    Text("Pick up right where you left off.")
                        .font(.system(size: 20, design: .rounded))
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .foregroundStyle(Theme.Colors.textSecondary)
                }

                // Email and password fields
                VStack(spacing: Theme.Spacing.l) {

                    // Email field
                    VStack(alignment: .leading, spacing: Theme.Spacing.s) {
                        Text("Email")
                            .font(Theme.Fonts.headline)
                            .foregroundStyle(Theme.Colors.textPrimary)

                        Squircle(
                            cornerRadius: Theme.Radius.field,
                            backgroundColor: Theme.Colors.background,
                            borderColor: Theme.Colors.textSecondary,
                            borderWidth: 0.5
                        ) {
                            TextField("you@example.com", text: $email)
                                .textInputAutocapitalization(.never)
                                .keyboardType(.emailAddress)
                                .autocorrectionDisabled()
                                .foregroundStyle(Theme.Colors.textPrimary)
                                .padding(Theme.Spacing.m)
                        }
                    }

                    // Password field
                    VStack(alignment: .leading, spacing: Theme.Spacing.s) {
                        Text("Password")
                            .font(Theme.Fonts.headline)
                            .foregroundStyle(Theme.Colors.textPrimary)

                        Squircle(
                            cornerRadius: Theme.Radius.field,
                            backgroundColor: Theme.Colors.background,
                            borderColor: Theme.Colors.textSecondary,
                            borderWidth: 0.5
                        ) {
                            HStack {
                                Group {
                                    if isPasswordVisible {
                                        TextField("Enter your password", text: $password)
                                    } else {
                                        SecureField("Enter your password", text: $password)
                                    }
                                }
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .foregroundStyle(Theme.Colors.textPrimary)

                                Button {
                                    isPasswordVisible.toggle()
                                } label: {
                                    Image(systemName: isPasswordVisible ? "eye.slash" : "eye")
                                        .foregroundStyle(Theme.Colors.textSecondary)
                                }
                                .buttonStyle(.plain)
                            }
                            .padding(Theme.Spacing.m)
                        }
                    }
                }
            }
            .padding(.horizontal, Theme.Spacing.l)

            // Login button and Sign Up link
            VStack(spacing: Theme.Spacing.l) {

                Button {
                    // Login authentication here
                } label: {
                    HStack {
                        Spacer()
                        Text("Log in")
                            .font(Theme.Fonts.button)
                        Spacer()
                        Image(systemName: "arrow.right")
                    }
                    .foregroundStyle(Theme.Colors.onAccent)
                    .padding(Theme.Spacing.m)
                }
                .buttonStyle(.glassProminent)
                .tint(Theme.Colors.onAccent2)
                .disabled(isLoading || email.isEmpty || password.isEmpty)

                NavigationLink {
                    SignUpView()
                } label: {
                    HStack(spacing: 4) {
                        Text("New to lately?")
                            .foregroundStyle(Theme.Colors.textSecondary)

                        Text("Create an account")
                            .fontWeight(.semibold)
                            .foregroundStyle(Theme.Colors.textPrimary)
                    }
                    .font(.system(size: 15, design: .rounded))
                }
            }
            .padding(.horizontal, Theme.Spacing.l)
            .padding(.top, 445)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Theme.Colors.background.ignoresSafeArea())
        .toolbar(.hidden, for: .navigationBar)
    }

    
}

#Preview {
    LogInView()
}
