import SwiftUI

/// One stop on the guided walk: a villager (standing still at their place) or a place in town
/// introduces itself.
struct TourStop {
    let name: String
    let color: Color
    let place: String
    let text: String
    /// Centre of the spotlight, in town art pixels, and its size. Nil for the closing card.
    var spot: (x: Double, y: Double)? = nil
    var size: Double = 28
    var isClosing = false

    init(_ v: VillagerID, place: String, text: String, isClosing: Bool = false) {
        let s = VillageLayout.tourSpot(v)
        self.init(name: v.name, color: v.color, place: place, text: text, spot: (s.x, s.y - 8), isClosing: isClosing)
    }

    init(name: String, color: Color, place: String, text: String, spot: (x: Double, y: Double)?, size: Double = 28, isClosing: Bool = false) {
        self.name = name; self.color = color; self.place = place; self.text = text
        self.spot = spot; self.size = size; self.isClosing = isClosing
    }

    /// Spotlight rect: origin is the centre, in town art pixels.
    var rect: CGRect? {
        guard let s = spot, !isClosing else { return nil }
        return CGRect(x: s.x, y: s.y, width: size, height: size)
    }

    static let all: [TourStop] = [
        TourStop(.pip, place: "Postman · Tasks",
                 text: "Hi! Give me your tasks and I'll carry them as letters. Finish one and I find a piece of my bike!"),
        TourStop(.mo, place: "Librarian · Notes",
                 text: "I keep your notes. Write, draw, add stickies and shapes. Every page fills my book."),
        TourStop(.bea, place: "Café owner · Focus",
                 text: "Grab a drink and focus with me. On breaks you can wander around and chat!"),
        TourStop(.juniper, place: "Gardener · Habits",
                 text: "Your habits grow into real plants. Water them daily to keep the streak alive."),
        TourStop(.rosie, place: "Baker · Treats",
                 text: "Focus sessions earn you treats. Eat one on a break, or save three to rescue a streak."),
        TourStop(name: "You!", color: Color(hex: 0x8E6BB8), place: "The Closet · Outfits",
                 text: "This lilac house is your closet! Focus, finish tasks and keep habits to unlock new outfits.",
                 spot: (180, 134), size: 46),
        TourStop(name: "Lumi", color: Color(hex: 0x7A4E8C), place: "Together House",
                 text: "Focus with people from all over the world! A new session starts every :00 and :30.",
                 spot: (214, 228)),
        TourStop(name: "Mayor Barnaby", color: Color(hex: 0x3E6B48), place: "The Old Oak · Town meeting",
                 text: "Tap the Old Oak and I'll call a town meeting. We'll tell you how your week went!",
                 spot: (109, 132)),
        TourStop(.pip, place: "Welcome home",
                 text: "Tap + any time to add a letter or a note. Have fun!",
                 isClosing: true)
    ]
}

/// Dims the town and shines a pulsing circle on one villager, with their speech card and a
/// little pointer underneath. Tap anywhere or Next to move on; Skip ends the tour.
struct TownTourOverlay: View {
    let step: Int
    /// Where a town art rect sits on screen right now.
    let screenRect: (CGRect) -> CGRect
    let next: () -> Void
    let skip: () -> Void
    @State private var pulse = false
    /// False while the map is gliding to the next villager; the circle and card appear once it stops.
    @State private var settled = false

    private var stop: TourStop { TourStop.all[step] }
    private var isLast: Bool { step == TourStop.all.count - 1 }
    private let cardHeight: CGFloat = 162

    var body: some View {
        GeometryReader { geo in
            let origin = geo.frame(in: .global).origin
            let hole = stop.rect.map { screenRect($0).offsetBy(dx: -origin.x, dy: -origin.y) }
            let cardW = min(geo.size.width - 32, 360)
            let cardX = (geo.size.width - cardW) / 2
            let below = hole.map { $0.maxY + 22 + cardHeight < geo.size.height - 140 } ?? true
            let cardTop: CGFloat = {
                guard let hole else { return geo.size.height * 0.45 - cardHeight / 2 }
                return below ? hole.maxY + 22 : hole.minY - 22 - cardHeight
            }()

            ZStack(alignment: .topLeading) {
                Path { p in
                    p.addRect(CGRect(origin: .zero, size: geo.size))
                    if settled, let hole { p.addEllipse(in: hole.insetBy(dx: -6, dy: -6)) }
                }
                .fill(Color.black.opacity(0.6), style: FillStyle(eoFill: true))

                if settled, let hole {
                    Circle()
                        .stroke(Theme.gold, lineWidth: 3)
                        .frame(width: hole.width + 12, height: hole.height + 12)
                        .scaleEffect(pulse ? 1.12 : 1)
                        .opacity(pulse ? 0.4 : 1)
                        .position(x: hole.midX, y: hole.midY)
                        .allowsHitTesting(false)

                    // Pointer from the card to the villager.
                    Pointer(up: below)
                        .fill(Theme.card)
                        .overlay(Pointer(up: below).stroke(Theme.ink, lineWidth: 2))
                        .frame(width: 22, height: 14)
                        .position(
                            x: min(max(hole.midX, cardX + 24), cardX + cardW - 24),
                            y: below ? cardTop - 6 : cardTop + cardHeight + 6
                        )
                        .zIndex(1)
                }

                if settled {
                    card
                        .frame(width: cardW, height: cardHeight)
                        .position(x: geo.size.width / 2, y: cardTop + cardHeight / 2)
                        .transition(.scale(scale: 0.92).combined(with: .opacity))
                }
            }
            .animation(.easeOut(duration: 0.22), value: settled)
            .contentShape(Rectangle())
            .onTapGesture(perform: advance)
        }
        .ignoresSafeArea()
        .onAppear {
            withAnimation(.easeInOut(duration: 0.8).repeatForever(autoreverses: true)) { pulse = true }
        }
        .task(id: step) {
            // Wait for the map's glide (0.55s) to finish so the circle lands right on the villager.
            settled = false
            try? await Task.sleep(for: .milliseconds(stop.rect == nil ? 150 : (step == 0 ? 1350 : 620)))
            settled = true
        }
        .sensoryFeedback(.selection, trigger: step)
    }

    /// One step per tap, and only once the current villager is shown.
    private func advance() {
        guard settled else { return }
        settled = false
        next()
    }

    private var card: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(stop.isClosing ? "That's Workdoro!" : stop.name)
                    .font(.pixel(18, .heavy))
                    .foregroundStyle(stop.isClosing ? Theme.ink : stop.color)
                Text(stop.place.uppercased())
                    .font(.pixel(10, .heavy))
                    .foregroundStyle(Theme.muted)
                Spacer(minLength: 0)
            }
            Text(stop.text)
                .font(.pixel(14, .semibold))
                .foregroundStyle(Theme.ink)
                .lineSpacing(2)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            HStack(spacing: 6) {
                ForEach(0..<TourStop.all.count, id: \.self) { i in
                    Rectangle()
                        .fill(i == step ? Theme.gold : (i < step ? Theme.ink.opacity(0.5) : Theme.ink.opacity(0.15)))
                        .frame(width: i == step ? 16 : 8, height: 8)
                }
                Spacer()
                if !isLast {
                    Button(action: skip) {
                        Text("Skip")
                            .font(.pixel(13, .heavy))
                            .foregroundStyle(Theme.muted)
                            .frame(minWidth: 44, minHeight: 38)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Skip the tour")
                }
                Button(action: advance) {
                    Text(isLast ? "Let's go!" : "Next ▸")
                        .font(.pixel(13, .heavy))
                        .foregroundStyle(Theme.ink)
                        .padding(.horizontal, 14)
                        .frame(height: 38)
                        .pixelBox(Theme.gold, shadow: 2)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(16)
        .pixelBox(Theme.card)
    }
}

/// A small triangle for the tooltip's pointer.
private struct Pointer: Shape {
    let up: Bool
    func path(in r: CGRect) -> Path {
        var p = Path()
        if up {
            p.move(to: CGPoint(x: r.minX, y: r.maxY))
            p.addLine(to: CGPoint(x: r.midX, y: r.minY))
            p.addLine(to: CGPoint(x: r.maxX, y: r.maxY))
        } else {
            p.move(to: CGPoint(x: r.minX, y: r.minY))
            p.addLine(to: CGPoint(x: r.midX, y: r.maxY))
            p.addLine(to: CGPoint(x: r.maxX, y: r.minY))
        }
        return p
    }
}
