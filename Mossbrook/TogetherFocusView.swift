import SwiftUI

/// Tilt mode for the Together House: the phone turns sideways and the camera settles on you at your desk.
/// Lamps low, dust drifting in the light, a big soft clock, and the people working next to you. No music.
struct TogetherFocusView: View {
    @Environment(VillageStore.self) private var store
    /// Everyone in the room right now, the same people the house draws.
    let scene: (Double) -> [StudyHallView.Item]
    /// How many are focusing in the shared session, you included.
    let focusing: () -> Int
    /// Send an emote or a one-tap line, the same ones as in the room.
    let react: (Int) -> Void
    let say: (Int) -> Void
    let exit: () -> Void

    @State private var showHint = true
    @State private var tray = false

    var body: some View {
        GeometryReader { geo in
            let upright = geo.size.height > geo.size.width
            let size = upright ? CGSize(width: geo.size.height, height: geo.size.width) : geo.size
            stage(size)
                .frame(width: size.width, height: size.height)
                .rotationEffect(.degrees(upright ? 90 : 0))
                .position(x: geo.size.width / 2, y: geo.size.height / 2)
        }
        .ignoresSafeArea()
        .background(Color(hex: 0x120B10).ignoresSafeArea())
        .onAppear { UIApplication.shared.isIdleTimerDisabled = true }
        .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
        .task {
            try? await Task.sleep(for: .seconds(4))
            withAnimation(.easeOut(duration: 1.2)) { showHint = false }
        }
        .sensoryFeedback(.impact(weight: .light), trigger: showHint)
    }

    // MARK: The scene

    private func stage(_ size: CGSize) -> some View {
        TimelineView(.animation(minimumInterval: 1.0 / 20)) { timeline in
            let now = timeline.date
            let t = now.timeIntervalSinceReferenceDate
            let items = scene(t)
            let me = items.first(where: \.mine)
            // About 160 room pixels across: your desk, your neighbours, the fireplace glowing behind.
            let s = max(size.width / 160, 1)
            let focus = me.map { CGPoint(x: $0.drawn.centerX, y: $0.drawn.headTop + 12) } ?? CGPoint(x: 64, y: 100)
            // A slow drift, like a camera breathing. Drawn one pixel bigger and slid by the fraction, so it glides.
            let cx = focus.x + sin(t * 0.11) * 2.2
            let cy = focus.y + sin(t * 0.07 + 1) * 1.2
            // You sit a little right of centre, so the clock has the wall to itself.
            let fx = cx - Double(size.width / s) * Self.spot.x
            let fy = cy - Double(size.height / s) * Self.spot.y
            let ox = -Int(fx.rounded(.down)), oy = -Int(fy.rounded(.down))
            let dx = (fx - fx.rounded(.down)) * s, dy = (fy - fy.rounded(.down)) * s
            let cols = Int(size.width / s) + 3, rows = Int(size.height / s) + 3
            let zoom = 1.0 + 0.012 * sin(t * 0.09)
            let slot = TogetherSchedule.upcoming(after: now, includeRunning: true)
            let weather = store.weather

            ZStack(alignment: .topLeading) {
                ZStack(alignment: .topLeading) {
                    PixelCanvas(cols: cols, rows: rows, s: s, frame: t) { p in
                        TogetherRenderer.draw(
                            p, t: t, cols: cols, rows: rows, ox: ox, oy: oy,
                            phase: .night, weather: weather, people: items.map(\.drawn),
                            // No hush glows here: zoomed in, they blur over faces.
                            catHeart: false, rosieBusy: false, quiet: false
                        )
                    }
                    .frame(width: CGFloat(cols) * s, height: CGFloat(rows) * s, alignment: .topLeading)
                    // Small name tags over the people near you, and anything they say.
                    ForEach(items, id: \.id) { item in
                        let x = (item.drawn.centerX + Double(ox)) * s
                        let y = (item.drawn.headTop + Double(oy) - 2.5) * s
                        if x > -40, x < Double(cols) * s + 40 {
                            tag(item)
                                .position(x: x, y: y)
                            if let line = item.say {
                                SpeechBubble(text: line, size: 11)
                                    .fixedSize()
                                    .position(x: x, y: y - 3 * s - 14)
                            }
                        }
                    }
                }
                .offset(x: -dx, y: -dy)
                .scaleEffect(zoom)
                .frame(width: size.width, height: size.height, alignment: .topLeading)
                .clipped()

                light(size)
                Dust(t: t).allowsHitTesting(false)
                hud(now: now, slot: slot, size: size)
                if tray {
                    reactTray
                        .padding(.trailing, 84)
                        .padding(.top, 20)
                        .frame(width: size.width, height: size.height, alignment: .topTrailing)
                        .transition(.scale(scale: 0.9, anchor: .topTrailing).combined(with: .opacity))
                }
            }
            .frame(width: size.width, height: size.height)
            .contentShape(Rectangle())
            .simultaneousGesture(TapGesture(count: 2).onEnded { exit() })
            .simultaneousGesture(TapGesture().onEnded { if tray { withAnimation(.snappy) { tray = false } } })
        }
    }

    /// Where you sit on screen.
    static let spot = UnitPoint(x: 0.6, y: 0.7)

    /// The edges falling off into the dark. No glow on anyone, so faces stay crisp.
    private func light(_ size: CGSize) -> some View {
        ZStack {
            RadialGradient(colors: [.clear, Color(hex: 0x120B10).opacity(0.2), Color(hex: 0x120B10).opacity(0.7)],
                           center: Self.spot, startRadius: size.width * 0.28, endRadius: size.width * 0.75)
            LinearGradient(colors: [Color(hex: 0x120B10).opacity(0.5), .clear], startPoint: .topLeading, endPoint: UnitPoint(x: 0.45, y: 0.55))
        }
        .allowsHitTesting(false)
    }

    private func tag(_ item: StudyHallView.Item) -> some View {
        Text(item.mine ? "you" : String(item.name.split(separator: " ").first ?? Substring(item.name)))
            .font(.pixel(10, .heavy))
            .foregroundStyle(item.mine ? Color(hex: 0x2B2233) : Color.white.opacity(0.85))
            .padding(.horizontal, 5).padding(.vertical, 1)
            .background(item.mine ? Color(hex: 0xFFD27A) : Color.black.opacity(0.35))
            .clipShape(Capsule())
            .fixedSize()
            .allowsHitTesting(false)
    }

    // MARK: Reactions

    /// The same emotes and one-tap lines as the room, in a little card by the buttons.
    private var reactTray: some View {
        VStack(alignment: .leading, spacing: 6) {
            LazyVGrid(columns: Array(repeating: GridItem(.fixed(38), spacing: 5), count: 6), spacing: 5) {
                ForEach(TogetherEmote.all.indices, id: \.self) { i in
                    Button { react(i); close() } label: {
                        SpriteView(sprite: TogetherEmote.all[i], pixel: 2.5)
                            .frame(width: 38, height: 32)
                            .pixelBox(Theme.card, shadow: 1)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(TogetherEmote.names[i])
                }
            }
            FlowRow(spacing: 5) {
                ForEach(TogetherEmote.phrases.indices, id: \.self) { i in
                    Button { say(i); close() } label: {
                        Text(TogetherEmote.phrases[i])
                            .font(.pixel(10, .bold)).foregroundStyle(Theme.ink)
                            .padding(.horizontal, 7).padding(.vertical, 5)
                            .pixelBox(Color(hex: 0xFFF6EA), shadow: 1)
                    }
                    .buttonStyle(.plain)
                }
            }
        }
        .frame(width: 6 * 38 + 5 * 5)
        .padding(9)
        .pixelBox(Theme.card)
    }

    private func close() { withAnimation(.snappy) { tray = false } }

    // MARK: The clock

    private func hud(now: Date, slot: TogetherSchedule.Slot, size: CGSize) -> some View {
        let f = store.activeFocus
        let shared = slot.focusing(at: now)
        let left: TimeInterval
        let total: TimeInterval
        let label: String
        if let f {
            left = f.end.timeIntervalSince(now)
            total = abs(f.end.timeIntervalSince(slot.focusEnd)) < 120 ? slot.focusEnd.timeIntervalSince(slot.start) : f.duration
            label = f.onBreak ? "ON A BREAK" : "FOCUSING TOGETHER"
        } else if shared {
            left = slot.focusEnd.timeIntervalSince(now)
            total = slot.focusEnd.timeIntervalSince(slot.start)
            label = "SESSION IN PROGRESS"
        } else {
            left = slot.start.timeIntervalSince(now)
            total = TimeInterval(TogetherSchedule.breakMinutes * 60)
            label = "NEXT SESSION AT \(TogetherSchedule.label(slot.start).uppercased())"
        }
        let fill = max(0, min(1, 1 - left / max(total, 1)))
        let n = focusing()
        let glow = Color(hex: 0xFFC98A)

        return ZStack(alignment: .topLeading) {
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    Circle()
                        .fill(Color(hex: 0x8FE3A8))
                        .frame(width: 6, height: 6)
                        .opacity(0.55 + 0.45 * sin(now.timeIntervalSinceReferenceDate * 2.4))
                        .shadow(color: Color(hex: 0x8FE3A8), radius: 4)
                    Text(label)
                        .font(.pixel(11, .heavy))
                        .tracking(2)
                        .foregroundStyle(.white.opacity(0.7))
                }
                Text(FocusFormat.clock(left))
                    .font(.pixel(min(64, size.height * 0.17), .heavy))
                    .monospacedDigit()
                    .foregroundStyle(Color(hex: 0xFFF3E2))
                    // A hard, stepped shadow like the Workdoro title instead of a glow.
                    .shadow(color: Color(hex: 0xE07A8F), radius: 0, x: 3, y: 3)
                    .shadow(color: Color(hex: 0x2B2233), radius: 0, x: 3, y: 3)
                    .contentTransition(.numericText())
                Text(n > 1 ? "\(n - 1) \(n == 2 ? "person" : "people") working with you" : "You're holding the room")
                    .font(.pixel(11, .bold))
                    .foregroundStyle(.white.opacity(0.55))
            }
            // Clear of the Dynamic Island, which sits on this side when the phone is tilted.
            .padding(.leading, 56)
            .padding(.top, 22)

            // A thin line along the bottom that fills as the session goes.
            VStack {
                Spacer()
                ZStack(alignment: .leading) {
                    Capsule().fill(.white.opacity(0.12))
                    Capsule().fill(LinearGradient(colors: [Color(hex: 0xFFD27A), Color(hex: 0xF7A6C4)], startPoint: .leading, endPoint: .trailing))
                        .frame(width: max(4, (size.width - 68) * fill))
                        .shadow(color: glow.opacity(0.6), radius: 6)
                }
                .frame(height: 3)
                .padding(.horizontal, 34)
                .padding(.bottom, 18)
            }

            HStack {
                Spacer()
                VStack(alignment: .trailing, spacing: 10) {
                    Button(action: exit) {
                        Image(systemName: "arrow.down.right.and.arrow.up.left")
                            .font(.system(size: 13, weight: .heavy))
                            .foregroundStyle(.white.opacity(0.75))
                            .frame(width: 40, height: 40)
                            .background(.white.opacity(0.08), in: Circle())
                            .overlay(Circle().strokeBorder(.white.opacity(0.15), lineWidth: 1))
                    }
                    .accessibilityLabel("Back to the room")
                    Button { withAnimation(.snappy) { tray.toggle() } } label: {
                        Image(systemName: "face.smiling.inverse")
                            .font(.system(size: 15, weight: .heavy))
                            .foregroundStyle(tray ? Color(hex: 0x2B2233) : .white.opacity(0.75))
                            .frame(width: 40, height: 40)
                            .background(tray ? Color(hex: 0xFFD27A) : .white.opacity(0.08), in: Circle())
                            .overlay(Circle().strokeBorder(.white.opacity(0.15), lineWidth: 1))
                    }
                    .accessibilityLabel("React")
                    if showHint {
                        Text("double tap to go back")
                            .font(.pixel(9, .bold))
                            .foregroundStyle(.white.opacity(0.45))
                            .transition(.opacity)
                    }
                }
                .padding(.trailing, 28)
                .padding(.top, 20)
            }
        }
        .frame(width: size.width, height: size.height, alignment: .topLeading)
        .accessibilityElement(children: .contain)
    }
}

/// Specks of dust floating up through the lamplight.
private struct Dust: View {
    let t: Double

    var body: some View {
        Canvas { ctx, size in
            for i in 0..<34 {
                let seed = Double(i) * 12.9898
                let speed = 4 + (sin(seed) * 0.5 + 0.5) * 9
                let baseX = (sin(seed * 3.1) * 0.5 + 0.5) * size.width
                let span = size.height + 40
                let y = size.height + 20 - (t * speed + (sin(seed * 7.3) * 0.5 + 0.5) * span).truncatingRemainder(dividingBy: span)
                let x = baseX + sin(t * 0.4 + seed) * 18
                let r = 0.8 + (sin(seed * 5.7) * 0.5 + 0.5) * 1.8
                // Brighter near the middle, where the lamp is.
                let mid = 1 - min(1, hypot(x / size.width - 0.5, y / size.height - 0.5) * 1.6)
                let a = (0.15 + 0.55 * mid) * (0.6 + 0.4 * sin(t * 1.3 + seed))
                ctx.fill(Path(ellipseIn: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2)),
                         with: .color(Color(hex: 0xFFE2B0).opacity(max(0, a))))
            }
        }
    }
}
