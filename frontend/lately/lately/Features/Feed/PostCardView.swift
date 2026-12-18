import SwiftUI

struct PostCardView: View {
    let post: Post
    let model: FeedViewModel
    let showComments: () -> Void

    @State private var burst = 0
    @State private var burstEmoji = FeedViewModel.heart
    @State private var picking = false

    private var heart: String { FeedViewModel.heart }
    private var username: String { post.author?.username ?? "unknown" }
    private var counts: [String: Int] { post.reactionCounts ?? [:] }
    private var commentCount: Int { post.commentCount ?? post.comments?.count ?? 0 }
    private var hearted: Bool { post.viewerReaction == heart }

    private var chips: [(emoji: String, count: Int)] {
        counts.filter { $0.key != heart && $0.value > 0 }
            .sorted { $0.value == $1.value ? $0.key < $1.key : $0.value > $1.value }
            .prefix(3).map { ($0.key, $0.value) }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            header
            DualPhoto(main: post.backImageUrl ?? post.frontImageUrl,
                      small: post.backImageUrl == nil ? nil : post.frontImageUrl)
                .overlay { ReactionBurst(emoji: burstEmoji, trigger: burst) }
                .onTapGesture(count: 2, perform: doubleTap)
            actions
            if !post.caption.isEmpty {
                Text("\(Text(username).font(FeedStyle.name))  \(post.caption)").font(FeedStyle.body)
            }
            if commentCount > 0 {
                Button("View all \(commentCount) comments", action: showComments)
                    .font(FeedStyle.body)
                    .foregroundStyle(Theme.Colors.textSecondary)
            }
        }
    }

    private var header: some View {
        NavigationLink(value: username) {
            HStack(spacing: 12) {
                Avatar(user: post.author, size: FeedStyle.avatar)
                VStack(alignment: .leading, spacing: 2) {
                    Text(username).font(FeedStyle.name)
                    Text(post.createdAt.shortAgo)
                        .font(FeedStyle.meta)
                        .foregroundStyle(Theme.Colors.textSecondary)
                }
                Spacer()
            }
        }
        .buttonStyle(.plain)
        .disabled(post.author == nil)
    }

    private var actions: some View {
        HStack(spacing: 14) {
            if post.canReact {
                Button { react(heart) } label: {
                    HStack(spacing: 6) {
                        Image(systemName: hearted ? "heart.fill" : "heart")
                            .foregroundStyle(hearted ? .red : Theme.Colors.textPrimary)
                            .symbolEffect(.bounce, value: hearted)
                        Text("\(counts[heart] ?? 0)")
                    }
                }
                Button { picking = true } label: { Image(systemName: "face.smiling") }
                    .accessibilityLabel("Add reaction")
                    .popover(isPresented: $picking) { picker }
                ForEach(chips, id: \.emoji) { chip in
                    Button { react(chip.emoji) } label: {
                        Text("\(chip.emoji) \(chip.count)")
                            .font(FeedStyle.meta.weight(.semibold))
                            .padding(.horizontal, 12).padding(.vertical, 6)
                            .background(Theme.Colors.card, in: .capsule)
                            .overlay { if post.viewerReaction == chip.emoji { Capsule().stroke(Theme.Colors.textPrimary, lineWidth: 1.5) } }
                    }
                }
            }
            Spacer()
            Button(action: showComments) {
                HStack(spacing: 6) {
                    Image(systemName: "bubble.right")
                    Text("\(commentCount)")
                }
            }
        }
        .font(.title3)
        .buttonStyle(.plain)
        .sensoryFeedback(.success, trigger: post.viewerReaction)
    }

    private var picker: some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 5), spacing: 8) {
            ForEach(model.emojis, id: \.self) { emoji in
                Button { picking = false; react(emoji) } label: {
                    Text(emoji).font(.title)
                        .padding(6)
                        .background(post.viewerReaction == emoji ? Theme.Colors.card : .clear, in: .circle)
                }
                .buttonStyle(.plain)
            }
        }
        .padding()
        .frame(width: 290)
        .presentationCompactAdaptation(.popover)
    }

    private func react(_ emoji: String) {
        if post.viewerReaction != emoji { burstEmoji = emoji; burst += 1 }
        Task { await model.toggleReaction(emoji, on: post.id) }
    }

    /// Double-tap only adds a heart, it never removes one
    private func doubleTap() {
        guard post.canReact else { return }
        if hearted { burstEmoji = heart; burst += 1 } else { react(heart) }
    }
}

/// Emoji pops over the photo with a tilt, throws off a ring of small ones, then floats away
struct ReactionBurst: View {
    let emoji: String
    let trigger: Int
    private struct Pop { var scale = 0.0; var opacity = 0.0; var lift = 0.0; var tilt = 0.0 }

    var body: some View {
        ZStack {
            Particles(emoji: emoji, trigger: trigger)
            Text(emoji)
                .font(.system(size: 110))
                .shadow(color: .black.opacity(0.25), radius: 14, y: 6)
                .keyframeAnimator(initialValue: Pop(), trigger: trigger) { view, pop in
                    view.scaleEffect(pop.scale)
                        .rotationEffect(.degrees(pop.tilt))
                        .offset(y: pop.lift)
                        .opacity(pop.opacity)
                } keyframes: { _ in
                    KeyframeTrack(\.scale) {
                        SpringKeyframe(1.25, duration: 0.25, spring: .bouncy)
                        SpringKeyframe(1.0, duration: 0.2, spring: .bouncy)
                        LinearKeyframe(1.0, duration: 0.3)
                        CubicKeyframe(0.8, duration: 0.3)
                    }
                    KeyframeTrack(\.tilt) {
                        CubicKeyframe(-12, duration: 0.15)
                        CubicKeyframe(8, duration: 0.25)
                        CubicKeyframe(0, duration: 0.6)
                    }
                    KeyframeTrack(\.lift) {
                        LinearKeyframe(0, duration: 0.7)
                        CubicKeyframe(-50, duration: 0.35)
                    }
                    KeyframeTrack(\.opacity) {
                        LinearKeyframe(1, duration: 0.05)
                        LinearKeyframe(1, duration: 0.65)
                        LinearKeyframe(0, duration: 0.35)
                    }
                }
        }
        .allowsHitTesting(false)
    }
}

private struct Particles: View {
    let emoji: String
    let trigger: Int
    private struct Fly { var distance = 0.0; var scale = 0.0; var opacity = 0.0 }

    var body: some View {
        ZStack {
            ForEach(0..<8, id: \.self) { i in
                let angle = Double(i) / 8 * 2 * .pi + 0.4
                Text(emoji)
                    .font(.system(size: 22))
                    .keyframeAnimator(initialValue: Fly(), trigger: trigger) { view, fly in
                        view.scaleEffect(fly.scale)
                            .opacity(fly.opacity)
                            .offset(x: cos(angle) * fly.distance, y: sin(angle) * fly.distance)
                    } keyframes: { _ in
                        KeyframeTrack(\.distance) {
                            LinearKeyframe(0, duration: 0.12)
                            CubicKeyframe(110, duration: 0.6)
                        }
                        KeyframeTrack(\.scale) {
                            LinearKeyframe(0, duration: 0.12)
                            CubicKeyframe(1, duration: 0.15)
                            CubicKeyframe(0.2, duration: 0.45)
                        }
                        KeyframeTrack(\.opacity) {
                            LinearKeyframe(0, duration: 0.12)
                            LinearKeyframe(1, duration: 0.3)
                            LinearKeyframe(0, duration: 0.3)
                        }
                    }
            }
        }
    }
}
