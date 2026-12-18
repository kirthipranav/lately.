import SwiftUI
import PhotosUI
import UIKit

struct ProfilePhotoView: View {
    
    @State private var showPhotoOptions = false
    @State private var showPhotoLibrary = false
    @State private var showCamera = false
    @State private var selectedPhoto: PhotosPickerItem?
    @State private var profileImage: UIImage?
    
    var body: some View {
        ZStack(alignment: .top) {
            
            // Step indicator
            VStack {
                HStack {
                    Spacer()
                    Text("STEP 2 OF 2")
                        .font(.system(size: 13, weight: .medium, design: .rounded))
                        .foregroundStyle(Theme.Colors.textSecondary)
                }
                .padding(.horizontal, Theme.Spacing.l)
                .padding(.top, 15)
                
                Spacer()
            }
            
            // Heading, subtitle and profile photo
            VStack(spacing: 30) {
                
                // Heading and subtitle
                VStack(spacing: 10) {
                    Text("Put a face to\nthe moments")
                        .font(.system(size: 40, weight: .bold, design: .rounded))
                        .foregroundStyle(Theme.Colors.textPrimary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    
                    Text("A photo helps your friends find you.\nYou can always add one later.")
                        .font(.system(size: 20, design: .rounded))
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .foregroundStyle(Theme.Colors.textSecondary)
                }
                
                // Profile photo and label
                VStack(spacing: 5) {

                    ZStack(alignment: .topLeading) {

                        // Profile image
                        Group {
                            if let profileImage {
                                Image(uiImage: profileImage)
                                    .resizable()
                                    .scaledToFill()
                            } else {
                                Image("DefaultProfilePicture")
                                    .resizable()
                                    .scaledToFit()
                            }
                        }
                        .frame(width: 275, height: 275)

                        // Camera button
                        Button {
                            showPhotoOptions = true
                        } label: {
                            Image(systemName: "camera.fill")
                                .font(.system(size: 30))
                                .foregroundStyle(Theme.Colors.onAccent)
                                .padding(12)
                                .background(Theme.Colors.onAccent2, in: Circle())
                        }
                        .offset(x: 190, y: 190)
                        .confirmationDialog(
                            "",
                            isPresented: $showPhotoOptions,
                            titleVisibility: .hidden
                        ) {
                            Button("Take Photo") {
                                showCamera = true
                            }

                            Button("Choose from Library") {
                                showPhotoLibrary = true
                            }
                        }
                    }

                    Text("Add a profile photo")
                        .font(.system(size: 20, weight: .bold, design: .rounded))
                        .foregroundStyle(Theme.Colors.textPrimary)
                }
                .frame(maxWidth: .infinity)
            }
            .padding(.horizontal, Theme.Spacing.l)
            .padding(.top, 65)
            
            // Continue button and Skip link
            VStack(spacing: Theme.Spacing.l) {
                Button {
                    // Profile photo action goes here
                } label: {
                    HStack {
                        Spacer()
                        Text("Continue")
                            .font(Theme.Fonts.button)
                        Spacer()
                    }
                    .foregroundStyle(Theme.Colors.onAccent)
                    .padding(Theme.Spacing.m)
                }
                .buttonStyle(.glassProminent)
                .tint(Theme.Colors.onAccent2)
                
                NavigationLink {
                    WelcomeView()
                } label: {
                    Text("Skip for now")
                        .foregroundStyle(Theme.Colors.textSecondary)
                        .font(.system(size: 15, design: .rounded))
                }
            }
            .padding(.horizontal, Theme.Spacing.l)
            .padding(.top, 600)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Theme.Colors.background.ignoresSafeArea())
        .toolbar(.hidden, for: .navigationBar)
        .photosPicker(
            isPresented: $showPhotoLibrary,
            selection: $selectedPhoto,
            matching: .images
        )
        .onChange(of: selectedPhoto) { _, newPhoto in
            Task {
                guard let data = try? await newPhoto?.loadTransferable(type: Data.self),
                      let image = UIImage(data: data) else {
                    return
                }

                profileImage = image
            }
        }
        .sheet(isPresented: $showCamera) {
            CameraPicker(image: $profileImage)
        }
    }
}


#Preview {
    ProfilePhotoView()
}
