import SwiftUI

struct PostCardView: View {
    let post: Post
    let model: FeedViewModel
    let showComments: () -> Void
    @State private var burst = 0

    private var liked: Bool { model.likedPosts.contains(post.id) }
    private var username: String { post.author?.username ?? "unknown" }

    var body: some View {
        VStack(alignment: .leading, spacing: Theme.Spacing.m) {
            header
            DualPhoto(main: post.imageUrl, small: nil) // small: front photo once the backend has one
                .overlay { HeartBurst(trigger: burst) }
                .onTapGesture(count: 2) {
                    model.react(post.id)
                    burst += 1
                }
            actions
            if !post.content.isEmpty {
                Text("\(Text(username).font(Theme.Fonts.headline))  \(post.content)")
                    .font(Theme.Fonts.body)
            }
            if let count = post.comments?.count, count > 0 {
                Button("View all \(count) comments", action: showComments)
                    .font(Theme.Fonts.body)
                    .foregroundStyle(Theme.Colors.textSecondary)
            }
        }
    }

    private var header: some View {
        NavigationLink(value: username) {
            HStack(spacing: Theme.Spacing.m) {
                Avatar(user: post.author)
                VStack(alignment: .leading) {
                    Text(username).font(Theme.Fonts.headline)
                    Text(post.createdAt, format: .relative(presentation: .numeric, unitsStyle: .abbreviated))
                        .font(Theme.Fonts.caption)
                        .foregroundStyle(Theme.Colors.textSecondary)
                }
                Spacer()
            }
        }
        .buttonStyle(.plain)
        .disabled(post.author == nil)
    }

    private var actions: some View {
        HStack(spacing: Theme.Spacing.l) {
            Button {
                let wasLiked = liked
                model.toggleLike(post.id)
                if !wasLiked { burst += 1 }
            } label: {
                Image(systemName: liked ? "heart.fill" : "heart")
                    .foregroundStyle(liked ? .red : Theme.Colors.textPrimary)
                    .symbolEffect(.bounce, value: liked)
            }
            .accessibilityLabel("React")
            Button(action: showComments) {
                Label("\(post.comments?.count ?? 0)", systemImage: "bubble.right")
            }
        }
        .font(.title2)
        .buttonStyle(.plain)
        .sensoryFeedback(.success, trigger: liked)
    }
}

/// Big heart that pops over the photo each time `trigger` changes
struct HeartBurst: View {
    let trigger: Int
    private struct Frame { var scale = 0.0; var opacity = 0.0 }

    var body: some View {
        Image(systemName: "heart.fill")
            .font(.system(size: 96))
            .foregroundStyle(.white)
            .shadow(radius: 16)
            .keyframeAnimator(initialValue: Frame(), trigger: trigger) { view, frame in
                view.scaleEffect(frame.scale).opacity(frame.opacity)
            } keyframes: { _ in
                KeyframeTrack(\.scale) {
                    SpringKeyframe(1.25, duration: 0.3, spring: .bouncy)
                    LinearKeyframe(1.0, duration: 0.25)
                    LinearKeyframe(0.7, duration: 0.2)
                }
                KeyframeTrack(\.opacity) {
                    LinearKeyframe(1, duration: 0.1)
                    LinearKeyframe(1, duration: 0.45)
                    LinearKeyframe(0, duration: 0.2)
                }
            }
            .allowsHitTesting(false)
    }
}