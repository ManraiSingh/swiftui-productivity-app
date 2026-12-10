import SwiftUI

/// Your closet: every skin, the ones you've earned and the ones still to earn.
struct ClosetView: View {
    @Environment(VillageStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var closet = Closet.shared
    @State private var picked: String?

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 10), count: 4)

    var body: some View {
        let stats = store.skinStats
        let shown = closet.skin(picked ?? closet.wearing)
        let owned = Skin.all.filter(closet.isOwned).count
        VStack(spacing: 0) {
            // The mirror stays put, so tapping an outfit far down the list
            // shows it right away without scrolling back up.
            preview(shown, stats: stats)
                .padding(.horizontal, 20)
                .padding(.top, 28)
                .padding(.bottom, 12)
                .background(Theme.paper)
                .zIndex(1)

            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    HStack {
                        Text("YOUR OUTFITS")
                            .font(.pixel(12))
                            .foregroundStyle(Theme.muted)
                        Spacer()
                        Text("\(owned) of \(Skin.all.count) owned")
                            .font(.pixel(12, .heavy))
                            .foregroundStyle(Theme.ink)
                    }
                    rarityKey
                    grid(Skin.all.filter { $0.set == nil && $0.rarity != .mythic }, stats: stats)

                    Text("SHINY MYTHICS")
                        .font(.pixel(12))
                        .foregroundStyle(SkinRarity.mythic.color)
                        .padding(.top, 4)
                    grid(Skin.all.filter { $0.rarity == .mythic }, stats: stats)

                    Text("SEASONAL SETS")
                        .font(.pixel(12))
                        .foregroundStyle(Theme.muted)
                        .padding(.top, 4)
                    grid(Skin.all.filter { $0.set != nil }, stats: stats)
                }
                .padding(.horizontal, 20)
                .padding(.top, 6)
                .padding(.bottom, 20)
            }
        }
        .background(Theme.paper)
        .presentationDragIndicator(.visible)
        .onAppear { closet.refresh(stats) }
        .onDisappear { closet.seen() }
    }

    /// You in a skin. Locked shiny ones don't shine yet.
    private func look(_ skin: Skin, _ has: Bool) -> Sprite {
        var s = skin.dress(Sprites.you)
        if !has { s.aura = nil }
        return s
    }

    // MARK: The mirror

    private func preview(_ skin: Skin, stats: SkinStats) -> some View {
        let has = closet.isOwned(skin)
        let wearing = closet.wearing == skin.id
        return HStack(alignment: .center, spacing: 16) {
            SpriteView(sprite: look(skin, has), pixel: 7)
                .grayscale(has ? 0 : 1)
                .opacity(has ? 1 : 0.55)
                .frame(width: 120, height: 120)
                .background(skin.rarity.tint)
                .clipped()
                .pixelBox(skin.rarity.tint, shadow: 2)
            VStack(alignment: .leading, spacing: 6) {
                Text("CLOSET")
                    .font(.pixel(11))
                    .foregroundStyle(Theme.muted)
                Text(skin.name)
                    .font(.pixel(24, .heavy))
                    .foregroundStyle(Theme.ink)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                rarityChip(skin.rarity, set: skin.set)
                if has {
                    Button {
                        closet.wear(skin)
                        SoundFX.shared.play(.open)
                    } label: {
                        Label(wearing ? "Wearing" : "Wear", systemImage: wearing ? "checkmark" : "tshirt.fill")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(PixelButtonStyle(fill: wearing ? Theme.card : skin.rarity.color, foreground: wearing ? Theme.ink : Theme.cream))
                    .disabled(wearing)
                } else {
                    Label(skin.unlock.label, systemImage: "lock.fill")
                        .font(.pixel(11, .heavy))
                        .foregroundStyle(Theme.ink)
                        .fixedSize(horizontal: false, vertical: true)
                    progressBar(skin, stats: stats)
                }
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .pixelBox(Theme.card)
    }

    // MARK: Pieces

    private func rarityChip(_ r: SkinRarity, set: String?) -> some View {
        HStack(spacing: 4) {
            Image(systemName: "diamond.fill").font(.system(size: 8, weight: .bold))
            Text(set.map { "\(r.name) · \($0)" } ?? r.name).font(.pixel(10, .heavy))
        }
        .foregroundStyle(r.color)
        .padding(.horizontal, 6)
        .padding(.vertical, 3)
        .background(r.tint)
        .overlay(Rectangle().strokeBorder(r.color, lineWidth: 1.5))
    }

    private var rarityKey: some View {
        HStack(spacing: 10) {
            ForEach(SkinRarity.allCases, id: \.rawValue) { r in
                HStack(spacing: 3) {
                    Image(systemName: "diamond.fill").font(.system(size: 7, weight: .bold)).foregroundStyle(r.color)
                    Text(r.name).font(.pixel(9, .heavy)).foregroundStyle(Theme.muted)
                }
            }
        }
        .lineLimit(1)
        .minimumScaleFactor(0.7)
    }

    private func progressBar(_ skin: Skin, stats: SkinStats) -> some View {
        let goal = max(skin.unlock.goal, 1)
        let now = min(stats.progress(skin.unlock), goal)
        return VStack(alignment: .leading, spacing: 3) {
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Rectangle().fill(Theme.paper)
                    Rectangle().fill(skin.rarity.color).frame(width: geo.size.width * CGFloat(now) / CGFloat(goal))
                }
                .overlay(Rectangle().strokeBorder(Theme.ink, lineWidth: 1.5))
            }
            .frame(height: 8)
            if goal > 1 {
                Text("\(now) / \(goal)").font(.pixel(10, .heavy)).foregroundStyle(Theme.muted)
            }
        }
    }

    private func grid(_ skins: [Skin], stats: SkinStats) -> some View {
        LazyVGrid(columns: columns, spacing: 10) {
            ForEach(skins) { skin in
                let has = closet.isOwned(skin)
                let selected = (picked ?? closet.wearing) == skin.id
                Button {
                    picked = skin.id
                    SoundFX.shared.play(.page)
                } label: {
                    VStack(spacing: 5) {
                        ZStack(alignment: .topTrailing) {
                            SpriteView(sprite: look(skin, has), pixel: 3)
                                .grayscale(has ? 0 : 1)
                                .opacity(has ? 1 : 0.4)
                                .frame(maxWidth: .infinity)
                            if !has {
                                Image(systemName: "lock.fill")
                                    .font(.system(size: 10, weight: .bold))
                                    .foregroundStyle(Theme.muted)
                            } else if closet.wearing == skin.id {
                                Image(systemName: "checkmark.circle.fill")
                                    .font(.system(size: 12, weight: .bold))
                                    .foregroundStyle(Color(hex: 0x6E9E4A))
                            } else if closet.fresh.contains(skin.id) {
                                Text("NEW")
                                    .font(.pixel(8, .heavy))
                                    .foregroundStyle(Theme.cream)
                                    .padding(.horizontal, 3)
                                    .background(Color(hex: 0xC2577A))
                            }
                        }
                        Text(skin.name)
                            .font(.pixel(10, .heavy))
                            .foregroundStyle(skin.rarity == .mythic ? Theme.cream.opacity(has ? 1 : 0.6) : (has ? Theme.ink : Theme.muted))
                            .lineLimit(1)
                            .minimumScaleFactor(0.7)
                        Rectangle().fill(skin.rarity.color).frame(height: 3)
                    }
                    .padding(.horizontal, 6)
                    .padding(.vertical, 8)
                    .frame(maxWidth: .infinity)
                    .pixelBox(has || skin.rarity == .mythic ? skin.rarity.tint : Theme.card, shadow: selected ? 3 : 1)
                    .overlay(Rectangle().strokeBorder(selected ? skin.rarity.color : .clear, lineWidth: 2.5))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(skin.name), \(skin.rarity.name)\(has ? "" : ", locked: \(skin.unlock.label)")")
            }
        }
    }
}
