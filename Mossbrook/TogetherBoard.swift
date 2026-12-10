import CloudKit
import SwiftUI

// MARK: - The scores

/// The Wall of Fame: who has focused the most in Together House sessions, this week and all time.
///
/// Like the house itself it lives in the app's public iCloud database. Each phone keeps one small
/// `HallScore` record about itself (its hall name, look and minutes) and reads the top of the list.
@MainActor @Observable
final class TogetherBoard {
    static let shared = TogetherBoard()

    struct Score: Sendable, Equatable {
        var total: Int
        var week: String
        var weekMinutes: Int
        var sessions: Int
    }

    struct Entry: Identifiable, Equatable {
        /// The visitor id from the house, so hiding and reporting work the same here.
        let id: String
        var name: String
        var look: Int
        var minutes: Int
        var sessions: Int
        var mine = false
    }

    enum Scope: Hashable { case week, all }

    enum Phase: Equatable {
        case idle, loading, ready
        case offline(String)
    }

    private(set) var phase: Phase = .idle
    private(set) var week: [Entry] = []
    private(set) var all: [Entry] = []

    private let container = CKContainer(identifier: "iCloud.com.manraisingh.workdoro")
    private var db: CKDatabase { container.publicCloudDatabase }
    static let type = "HallScore"
    static let limit = 50
    /// More than this can't be real (every session of the week, around the clock), so it's left off the wall.
    static let weekCap = 7 * 48 * TogetherSchedule.focusMinutes

    private var demo: Bool {
        #if DEBUG
        ProcessInfo.processInfo.arguments.contains("-hallDemo")
        #else
        false
        #endif
    }

    // MARK: Weeks

    /// The week a session counts towards, the same for everyone: ISO weeks in UTC, Monday to Sunday.
    nonisolated static func weekID(_ date: Date = .now) -> String {
        let c = calendar.dateComponents([.yearForWeekOfYear, .weekOfYear], from: date)
        return String(format: "%04d-%02d", c.yearForWeekOfYear ?? 0, c.weekOfYear ?? 0)
    }

    /// When this week's wall is wiped and everyone starts again at zero.
    nonisolated static func weekEnds(after date: Date = .now) -> Date {
        let start = calendar.dateInterval(of: .weekOfYear, for: date)?.end
        return start ?? date.addingTimeInterval(7 * 86_400)
    }

    nonisolated private static let calendar: Calendar = {
        var c = Calendar(identifier: .iso8601)
        c.timeZone = TimeZone(identifier: "UTC")!
        return c
    }()

    // MARK: Me

    private var myID: String { HallService.shared.myID }
    private var recordID: CKRecord.ID { CKRecord.ID(recordName: "score-" + myID) }
    private var myName: String { NameRules.clean(UserDefaults.standard.string(forKey: "hallName") ?? "") }
    /// Your look plus the outfit you're wearing, so the wall shows you in it.
    private var myLook: Int { PlayerLook.encode(look: UserDefaults.standard.integer(forKey: "hallLook"), skin: PlayerLook.skin) }

    /// Puts your latest minutes on the wall. Called after every Together session and when the wall opens.
    func submit(_ score: Score) {
        guard !demo, score.total > 0, NameRules.problem(myName) == nil else { return }
        let record = CKRecord(recordType: Self.type, recordID: recordID)
        record["name"] = myName
        record["look"] = myLook
        record["total"] = score.total
        record["week"] = score.week
        record["weekMinutes"] = score.weekMinutes
        record["sessions"] = score.sessions
        Task { _ = try? await db.modifyRecords(saving: [record], deleting: [], savePolicy: .allKeys) }
    }

    func forget() {
        guard !demo else { return }
        let id = recordID
        Task { _ = try? await db.deleteRecord(withID: id) }
    }

    // MARK: Reading the wall

    func load(_ mine: Score) async {
        if case .ready = phase {} else { phase = .loading }
        #if DEBUG
        if demo {
            week = merged(Self.sampleWeek, mine: mine.weekMinutes, sessions: mine.sessions)
            all = merged(Self.sampleAll, mine: mine.total, sessions: mine.sessions)
            phase = .ready
            return
        }
        #endif
        submit(mine)
        do {
            async let w = fetch(NSPredicate(format: "week == %@", mine.week), sort: "weekMinutes")
            async let a = fetch(NSPredicate(format: "total > 0"), sort: "total")
            let (wk, at) = try await (w, a)
            week = merged(wk.filter { $0.minutes <= Self.weekCap }, mine: mine.weekMinutes, sessions: mine.sessions)
            all = merged(at, mine: mine.total, sessions: mine.sessions)
            phase = .ready
        } catch let error as CKError where error.code == .unknownItem {
            // Nobody has put a score up yet.
            week = merged([], mine: mine.weekMinutes, sessions: mine.sessions)
            all = merged([], mine: mine.total, sessions: mine.sessions)
            phase = .ready
        } catch let error as CKError where [.networkUnavailable, .networkFailure, .serviceUnavailable, .requestRateLimited].contains(error.code) {
            phase = .offline("Can't reach the house. Check your connection.")
        } catch {
            #if DEBUG
            print("BOARD load failed:", error)
            #endif
            phase = .offline("Rosie is still hanging the wall up. Check back soon!")
        }
    }

    private func fetch(_ predicate: NSPredicate, sort key: String) async throws -> [Entry] {
        let query = CKQuery(recordType: Self.type, predicate: predicate)
        query.sortDescriptors = [NSSortDescriptor(key: key, ascending: false)]
        let (results, _) = try await db.records(matching: query, desiredKeys: ["name", "look", key, "sessions"], resultsLimit: Self.limit)
        let hidden = HallService.shared.hidden
        return results.compactMap { id, result in
            guard let r = try? result.get() else { return nil }
            let visitor = String(id.recordName.dropFirst("score-".count))
            let name = NameRules.clean(r["name"] as? String ?? "")
            guard visitor != myID, !hidden.contains(visitor), NameRules.problem(name) == nil else { return nil }
            let minutes = max(r[key] as? Int ?? 0, 0)
            guard minutes > 0 else { return nil }
            return Entry(id: visitor, name: name, look: r["look"] as? Int ?? 0, minutes: minutes, sessions: max(r["sessions"] as? Int ?? 0, 0))
        }
    }

    /// Your own line always shows your latest minutes, even before iCloud catches up.
    private func merged(_ others: [Entry], mine: Int, sessions: Int) -> [Entry] {
        var list = others.filter { $0.id != myID }
        if mine > 0 {
            list.append(Entry(id: myID, name: myName.isEmpty ? "You" : myName, look: myLook, minutes: mine, sessions: sessions, mine: true))
        }
        return list.sorted { $0.minutes != $1.minutes ? $0.minutes > $1.minutes : $0.mine }
    }

    #if DEBUG
    private static let sampleWeek: [Entry] = [
        ("Sleepy Otter", 2 + 43_000, 615), ("Mellow Fox", 5 + 41_000, 540), ("Starry Owl", 8 + 27_000, 425), ("Honey Panda", 11, 350),
        ("Cozy Hedgehog", 3, 300), ("Minty Seal", 14, 250), ("Velvet Wren", 7, 200), ("Peachy Lamb", 10, 150),
        ("Breezy Mole", 4, 100), ("Lucky Frog", 13, 75), ("Misty Puffin", 6, 50)
    ].enumerated().map { i, e in Entry(id: "demo\(i)", name: e.0, look: e.1, minutes: e.2, sessions: e.2 / 25) }
    private static let sampleAll: [Entry] = [
        ("Mellow Fox", 5, 4_820), ("Sleepy Otter", 2, 4_115), ("Honey Panda", 11, 3_300), ("Starry Owl", 8, 2_675),
        ("Quiet Koala", 9, 2_050), ("Cozy Hedgehog", 3, 1_725), ("Minty Seal", 14, 1_300), ("Velvet Wren", 7, 950),
        ("Peachy Lamb", 10, 600), ("Lucky Frog", 13, 375)
    ].enumerated().map { i, e in Entry(id: "demo\(i)", name: e.0, look: e.1, minutes: e.2, sessions: e.2 / 25) }
    #endif
}

/// "45m", "3h 20m", "112h".
func togetherTime(_ minutes: Int) -> String {
    if minutes < 60 { return "\(minutes)m" }
    let h = minutes / 60, m = minutes % 60
    return h >= 100 || m == 0 ? "\(h)h" : "\(h)h \(m)m"
}

// MARK: - The wall

struct TogetherBoardView: View {
    @Environment(VillageStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var board = TogetherBoard.shared
    @State private var scope: TogetherBoard.Scope = .week
    @State private var picked: TogetherBoard.Entry?

    private var entries: [TogetherBoard.Entry] { scope == .week ? board.week : board.all }
    private var myRank: Int? { entries.firstIndex(where: \.mine).map { $0 + 1 } }

    static let pink = Color(hex: 0xF7B7CF)
    static let rose = Color(hex: 0xC2577A)
    static let silver = Color(hex: 0xD5DCE8)
    static let bronze = Color(hex: 0xE8A878)
    static let wood = Color(hex: 0x8A5A3B)

    var body: some View {
        VStack(spacing: 0) {
            top
            ScrollView {
                VStack(spacing: 14) {
                    switch board.phase {
                    case .idle where entries.isEmpty, .loading where entries.isEmpty:
                        BakingDots().padding(.top, 60)
                    case .offline(let why) where entries.isEmpty:
                        note(why)
                    default:
                        if entries.isEmpty {
                            note(scope == .week ? "The wall is empty this week. Finish a Together session to be first up!" : "Nobody's on the wall yet. Finish a Together session to be first up!")
                        } else {
                            podium
                            rows
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.top, 14)
                .padding(.bottom, 24)
                .frame(maxWidth: 560)
                .frame(maxWidth: .infinity)
            }
            .refreshable { await board.load(store.togetherScore) }
            youCard
        }
        .background(Theme.paper.ignoresSafeArea())
        .environment(\.colorScheme, .light)
        .task { await board.load(store.togetherScore) }
        .animation(.snappy, value: scope)
        .sensoryFeedback(.selection, trigger: scope)
        .confirmationDialog(picked?.name ?? "", isPresented: Binding(get: { picked != nil }, set: { if !$0 { picked = nil } }), titleVisibility: .visible) {
            if let p = picked {
                Button("Hide \(p.name)") { hide(p, report: false) }
                Button("Report name", role: .destructive) { hide(p, report: true) }
            }
        } message: {
            Text("Hiding only affects you. Reporting also hides them, and names reported by several people are hidden for everyone.")
        }
    }

    // MARK: Top

    private var top: some View {
        VStack(spacing: 10) {
            Bunting().frame(height: 18)
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 5) {
                    HStack(spacing: 6) {
                        SpriteView(sprite: StudyHallView.crown, pixel: 2.5)
                        Text("WALL OF FAME")
                            .font(.pixel(17, .heavy))
                            .foregroundStyle(Theme.ink)
                    }
                    .padding(.horizontal, 10).padding(.vertical, 6)
                    .pixelBox(Self.pink, shadow: 3)
                    Text("Minutes focused together in the house")
                        .font(.pixel(11, .bold))
                        .foregroundStyle(Theme.muted)
                }
                Spacer()
                Button { dismiss() } label: {
                    Image(systemName: "xmark")
                        .font(.system(size: 15, weight: .heavy))
                        .foregroundStyle(Theme.ink)
                        .frame(width: 44, height: 44)
                        .pixelBox(Theme.card, shadow: 2)
                }
                .accessibilityLabel("Close the Wall of Fame")
            }
            .padding(.horizontal, 16)
            HStack(spacing: 8) {
                tab("THIS WEEK", .week)
                tab("ALL TIME", .all)
            }
            .padding(.horizontal, 16)
            if scope == .week {
                TimelineView(.periodic(from: .now, by: 60)) { tl in
                    Text("New week in \(countdown(to: TogetherBoard.weekEnds(after: tl.date), from: tl.date)) · everyone starts at 0")
                        .font(.pixel(10, .bold))
                        .foregroundStyle(Theme.muted)
                }
            }
        }
        .padding(.top, 10)
        .padding(.bottom, 10)
        .background(Theme.cream)
        .overlay(alignment: .bottom) { Rectangle().fill(Theme.ink).frame(height: 2) }
    }

    private func tab(_ title: String, _ s: TogetherBoard.Scope) -> some View {
        Button { scope = s } label: {
            Text(title)
                .font(.pixel(12, .heavy))
                .foregroundStyle(Theme.ink)
                .frame(maxWidth: .infinity, minHeight: 36)
                .pixelBox(scope == s ? Theme.gold : Theme.card, shadow: scope == s ? 1 : 3)
                .offset(x: scope == s ? 2 : 0, y: scope == s ? 2 : 0)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(scope == s ? .isSelected : [])
    }

    // MARK: Podium

    private var podium: some View {
        let top = Array(entries.prefix(3))
        let order = [1, 0, 2].filter { $0 < top.count }
        return HStack(alignment: .bottom, spacing: 8) {
            ForEach(order, id: \.self) { i in
                step(top[i], place: i)
            }
        }
        .padding(.top, 8)
    }

    private func step(_ e: TogetherBoard.Entry, place: Int) -> some View {
        let height: CGFloat = [96, 70, 52][place]
        let color = [Theme.gold, Self.silver, Self.bronze][place]
        return VStack(spacing: 4) {
            if place == 0 {
                SpriteView(sprite: StudyHallView.crown, pixel: 3.5)
            }
            if place == 0 {
                BobbingSprite(sprite: HallLooks.sprite(e.look), pixel: 4)
            } else {
                SpriteView(sprite: HallLooks.sprite(e.look), pixel: 3.5)
            }
            Text(e.mine ? "You" : e.name)
                .font(.pixel(10, .heavy))
                .foregroundStyle(Theme.ink)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .padding(.horizontal, 4).padding(.vertical, 2)
                .background(e.mine ? Theme.gold : Theme.card)
                .overlay(Rectangle().strokeBorder(Theme.ink, lineWidth: 1.5))
            Text(togetherTime(e.minutes))
                .font(.pixel(place == 0 ? 15 : 13, .heavy))
                .foregroundStyle(place == 0 ? Self.rose : Theme.ink)
                .monospacedDigit()
            ZStack(alignment: .top) {
                Rectangle().fill(color)
                Rectangle().fill(.white.opacity(0.45)).frame(height: 5)
                Text("\(place + 1)")
                    .font(.pixel(place == 0 ? 30 : 24, .heavy))
                    .foregroundStyle(Theme.ink)
                    .padding(.top, 10)
            }
            .frame(height: height)
            .overlay(Rectangle().strokeBorder(Theme.ink, lineWidth: 2))
            .background(Rectangle().fill(Theme.ink).offset(x: 3, y: 3))
        }
        .frame(maxWidth: .infinity)
        .contentShape(Rectangle())
        .onLongPressGesture { if !e.mine { picked = e } }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Number \(place + 1), \(e.mine ? "you" : e.name), \(togetherTime(e.minutes))")
    }

    // MARK: Everyone else

    private var rows: some View {
        let best = max(entries.first?.minutes ?? 1, 1)
        return VStack(spacing: 8) {
            ForEach(Array(entries.enumerated()).dropFirst(3), id: \.element.id) { i, e in
                row(e, rank: i + 1, best: best)
            }
        }
    }

    private func row(_ e: TogetherBoard.Entry, rank: Int, best: Int) -> some View {
        HStack(spacing: 10) {
            Text("\(rank)")
                .font(.pixel(13, .heavy))
                .foregroundStyle(Theme.ink)
                .monospacedDigit()
                .frame(width: 30, height: 30)
                .background(Self.pink.opacity(0.6))
                .overlay(Rectangle().strokeBorder(Theme.ink, lineWidth: 1.5))
            SpriteView(sprite: HallLooks.sprite(e.look), pixel: 2)
            VStack(alignment: .leading, spacing: 4) {
                Text(e.mine ? "\(e.name) (you)" : e.name)
                    .font(.pixel(12, .heavy))
                    .foregroundStyle(Theme.ink)
                    .lineLimit(1)
                GeometryReader { g in
                    ZStack(alignment: .leading) {
                        Rectangle().fill(Theme.empty)
                        Rectangle().fill(e.mine ? Self.rose : Theme.leaf)
                            .frame(width: max(4, g.size.width * CGFloat(e.minutes) / CGFloat(best)))
                    }
                    .overlay(Rectangle().strokeBorder(Theme.ink, lineWidth: 1))
                }
                .frame(height: 7)
            }
            Text(togetherTime(e.minutes))
                .font(.pixel(13, .heavy))
                .foregroundStyle(Theme.ink)
                .monospacedDigit()
                .frame(minWidth: 66, alignment: .trailing)
        }
        .padding(.horizontal, 10).padding(.vertical, 8)
        .pixelBox(e.mine ? Color(hex: 0xFFE9A8) : Theme.card, shadow: 2)
        .contentShape(Rectangle())
        .onLongPressGesture { if !e.mine { picked = e } }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Number \(rank), \(e.mine ? "you" : e.name), \(togetherTime(e.minutes))")
    }

    // MARK: You

    private var youCard: some View {
        let mine = scope == .week ? store.togetherWeekMinutes : store.togetherMinutes
        return HStack(spacing: 12) {
            BobbingSprite(sprite: HallLooks.sprite(PlayerLook.encode(look: UserDefaults.standard.integer(forKey: "hallLook"), skin: PlayerLook.skin)), pixel: 2.5)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    Text(myRank.map { "#\($0)" } ?? "Not on the wall yet")
                        .font(.pixel(14, .heavy))
                        .foregroundStyle(Self.rose)
                    if mine > 0 {
                        Text("· \(togetherTime(mine))")
                            .font(.pixel(14, .heavy))
                            .foregroundStyle(Theme.ink)
                    }
                }
                Text(nudge(mine))
                    .font(.pixel(11, .bold))
                    .foregroundStyle(Theme.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 14).padding(.vertical, 10)
        .frame(maxWidth: 560)
        .pixelBox(Theme.cream, shadow: 3)
        .padding(.horizontal, 16)
        .padding(.top, 8)
        .padding(.bottom, 8)
        .frame(maxWidth: .infinity)
        .background(Theme.paper)
    }

    /// One friendly line about what it takes to climb.
    private func nudge(_ mine: Int) -> String {
        let next = TogetherSchedule.label(TogetherSchedule.upcoming(after: .now, includeRunning: false).start)
        guard mine > 0, let rank = myRank else {
            return "Join the \(next) session and you're on it!"
        }
        if rank == 1 {
            let lead = entries.count > 1 ? mine - entries[1].minutes : 0
            return lead > 0 ? "You wear the crown, \(togetherTime(lead)) ahead. Keep it!" : "You wear the crown. Keep it!"
        }
        let ahead = entries[rank - 2]
        let gap = ahead.minutes - mine + 1
        let sessions = Int((Double(gap) / Double(TogetherSchedule.focusMinutes)).rounded(.up))
        let who = rank == 2 ? "take the crown" : "pass \(ahead.name)"
        return "\(sessions == 1 ? "One more session" : "\(sessions) more sessions") to \(who)!"
    }

    // MARK: Bits

    private func note(_ text: String) -> some View {
        VStack(spacing: 12) {
            BobbingSprite(sprite: VillagerID.rosie.sprite, pixel: 4)
            Text(text)
                .font(.pixel(12, .bold))
                .foregroundStyle(Theme.ink)
                .multilineTextAlignment(.center)
                .padding(12)
                .pixelBox(Theme.card, shadow: 2)
        }
        .padding(.top, 40)
    }

    private func countdown(to end: Date, from now: Date) -> String {
        let s = max(0, Int(end.timeIntervalSince(now)))
        let d = s / 86_400, h = (s % 86_400) / 3_600, m = (s % 3_600) / 60
        if d > 0 { return "\(d)d \(h)h" }
        if h > 0 { return "\(h)h \(m)m" }
        return "\(max(m, 1))m"
    }

    private func hide(_ e: TogetherBoard.Entry, report: Bool) {
        let v = HallVisitor(id: e.id, name: e.name, look: e.look)
        if report { HallService.shared.report(v) } else { HallService.shared.hide(v) }
        Task { await board.load(store.togetherScore) }
    }
}

/// A string of little party flags across the top of the wall.
private struct Bunting: View {
    var body: some View {
        Canvas { ctx, size in
            let colors = [TogetherBoardView.pink, Theme.gold, Color(hex: 0x9AD0F5), Color(hex: 0xA3DE88)]
            let w: CGFloat = 22
            var string = Path()
            string.move(to: CGPoint(x: 0, y: 2))
            string.addLine(to: CGPoint(x: size.width, y: 2))
            ctx.stroke(string, with: .color(Theme.ink), lineWidth: 2)
            var x: CGFloat = 4
            var i = 0
            while x < size.width {
                var flag = Path()
                flag.move(to: CGPoint(x: x, y: 2))
                flag.addLine(to: CGPoint(x: x + w - 6, y: 2))
                flag.addLine(to: CGPoint(x: x + (w - 6) / 2, y: size.height - 1))
                flag.closeSubpath()
                ctx.fill(flag, with: .color(colors[i % colors.count]))
                ctx.stroke(flag, with: .color(Theme.ink), lineWidth: 1.5)
                x += w
                i += 1
            }
        }
        .accessibilityHidden(true)
    }
}
