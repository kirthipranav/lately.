import SwiftUI
import Combine

struct SignUpView: View {
    
    @State private var username = ""
    @State private var email = ""
    @State private var password = ""
    @State private var isPasswordVisible = false
    @State private var message = ""
    @State private var isLoading = false
    @State private var showProfilePhotoPage = false

    var body: some View {
        
        // Step indicator - fixed at top right
        VStack {
            HStack {
                Spacer()

                Text("STEP 1 OF 2")
                    .font(.system(size: 13, weight: .medium, design: .rounded))
                    .foregroundStyle(Theme.Colors.textSecondary)
            }
            .padding(.horizontal, Theme.Spacing.l)
        }

        ZStack(alignment: .top) {

            // Heading, subtitle and input fields
            VStack(spacing: 30) {

                // Heading and subtitle
                VStack(spacing: 10) {
                    Text("Make it yours.")
                        .font(.system(size: 40, weight: .bold, design: .rounded))
                        .foregroundStyle(Theme.Colors.textPrimary)
                        .frame(maxWidth: .infinity, alignment: .leading)

                    Text("Your everyday moments start here.")
                        .font(.system(size: 20, design: .rounded))
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .foregroundStyle(Theme.Colors.textSecondary)
                }

                // Input fields
                VStack(spacing: Theme.Spacing.l) {

                    // Username field
                    VStack(alignment: .leading, spacing: Theme.Spacing.s) {
                        Text("Username")
                            .font(Theme.Fonts.headline)
                            .foregroundStyle(Theme.Colors.textPrimary)

                        Squircle(
                            cornerRadius: Theme.Radius.field,
                            backgroundColor: Theme.Colors.background,
                            borderColor: Theme.Colors.textSecondary,
                            borderWidth: 0.5
                        ) {
                            TextField("How should your friends find you?", text: $username)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .foregroundStyle(Theme.Colors.textPrimary)
                                .padding(Theme.Spacing.m)
                        }
                    }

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
                                        TextField("At least 8 characters", text: $password)
                                    } else {
                                        SecureField("At least 8 characters", text: $password)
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

            // Continue button and Log in link
            VStack(spacing: Theme.Spacing.l) {

                Button {
                    // Creating user action here
                    
                    showProfilePhotoPage = true
                    
                } label: {
                    HStack {
                        Spacer()
                        Text("Continue")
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
                    LogInView()
                } label: {
                    HStack(spacing: 4) {
                        Text("Already have an account?")
                            .foregroundStyle(Theme.Colors.textSecondary)

                        Text("Log in")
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
        
        .navigationDestination(isPresented: $showProfilePhotoPage) {
            ProfilePhotoView(
                username: username,
                email: email,
                password: password
            )
        }

    }
}


#Preview {
    SignUpView()
}
