import SwiftUI

// MARK: - Skins: outfits for you, kept in the closet

/// How hard a skin is to get.
enum SkinRarity: Int, CaseIterable, Comparable {
    case common, uncommon, rare, epic, legendary

    static func < (a: Self, b: Self) -> Bool { a.rawValue < b.rawValue }

    var name: String { ["Common", "Uncommon", "Rare", "Epic", "Legendary"][rawValue] }
    var color: Color { Color(hex: [0x6B8BB5, 0x6E9E4A, 0x9A6AC8, 0xE08A3A, 0xE0B02A][rawValue]) }
    var tint: Color { Color(hex: [0xEEF2F8, 0xEEF6E6, 0xF3ECFA, 0xFCEEE0, 0xFFF6D6][rawValue]) }
}

/// What earns a skin. Everything counts from your whole history, and once a skin is yours it stays yours.
enum SkinUnlock {
    case free
    case tasks(Int)
    case focusMinutes(Int)
    case sessions(Int)
    case notes(Int)
    case habitChecks(Int)
    case habitStreak(Int)
    case dayStreak(Int)
    case treats(Int)
    case together(Int)
    case bikeFixed
    /// Open Workdoro during one of these months (1 = January).
    case season([Int], String)

    var goal: Int {
        switch self {
        case .free, .bikeFixed, .season: 1
        case .tasks(let n), .focusMinutes(let n), .sessions(let n), .notes(let n), .habitChecks(let n),
             .habitStreak(let n), .dayStreak(let n), .treats(let n), .together(let n): n
        }
    }

    var label: String {
        switch self {
        case .free: "Free"
        case .tasks(let n): "Finish \(count(n, "task"))"
        case .focusMinutes(let n): n >= 60 && n % 60 == 0 ? "Focus for \(count(n / 60, "hour"))" : "Focus for \(n) minutes"
        case .sessions(let n): "Finish \(count(n, "focus session"))"
        case .notes(let n): "Write \(count(n, "note"))"
        case .habitChecks(let n): "Tick off habits \(n) times"
        case .habitStreak(let n): "Keep one habit \(n) days in a row"
        case .dayStreak(let n): "Show up \(n) days in a row"
        case .treats(let n): "Earn \(count(n, "treat"))"
        case .together(let n): "Focus with others \(n == 1 ? "once" : "\(n) times") in the Together House"
        case .bikeFixed: "Fix Pip's bike"
        case .season(_, let when): "Open Workdoro in \(when)"
        }
    }

    private func count(_ n: Int, _ word: String) -> String { n == 1 ? "1 \(word)" : "\(n) \(word)s" }
}

/// Your numbers, read from the store, that skins unlock against.
struct SkinStats {
    var tasks = 0, focusMinutes = 0, sessions = 0, notes = 0, habitChecks = 0
    var habitStreak = 0, dayStreak = 0, treats = 0, together = 0
    var bikeFixed = false
    var month = Calendar.current.component(.month, from: Date())

    func progress(_ u: SkinUnlock) -> Int {
        switch u {
        case .free: 1
        case .tasks: tasks
        case .focusMinutes: focusMinutes
        case .sessions: sessions
        case .notes: notes
        case .habitChecks: habitChecks
        case .habitStreak: habitStreak
        case .dayStreak: dayStreak
        case .treats: treats
        case .together: together
        case .bikeFixed: bikeFixed ? 1 : 0
        case .season(let months, _): months.contains(month) ? 1 : 0
        }
    }

    func met(_ u: SkinUnlock) -> Bool { progress(u) >= u.goal }
}

struct Skin: Identifiable {
    let id: String
    let name: String
    let rarity: SkinRarity
    let unlock: SkinUnlock
    /// Seasonal sets are shown in their own shelf.
    var set: String? = nil
    /// Rows drawn over your character, top to bottom. "." keeps what's there; every other letter is
    /// a colour from `palette` ("k" is the usual ink outline).
    let overlay: [Int: String]
    let palette: [Character: Color]

    /// You, wearing this. Your own drawing stays exactly as it is underneath.
    func dress(_ base: Sprite) -> Sprite {
        guard !overlay.isEmpty else { return base }
        var rows = base.rows.map { String($0) }
        for (r, line) in overlay where r < rows.count {
            var row = Array(rows[r])
            for (c, ch) in line.enumerated() where ch != "." && c < row.count { row[c] = ch }
            rows[r] = String(row)
        }
        var colors = base.palette
        colors["k"] = VillageRenderer.ink
        for (k, v) in palette { colors[k] = v }
        return Sprite(rows, colors)
    }
}

/// The skin you're wearing, shared with the drawing code (the café and the Together House).
enum PlayerLook {
    nonisolated(unsafe) static var skin: Skin = Skin.all[0]
    nonisolated(unsafe) static var sprite: Sprite = Sprites.you

    static func wear(_ skin: Skin) {
        self.skin = skin
        sprite = skin.dress(Sprites.you)
    }

    /// The Together House shares a look number with everyone. Skins ride along in the thousands, so
    /// older versions of the app (which wrap the number by 10 looks) still see your plain look.
    static func encode(look: Int, skin: Skin) -> Int {
        let i = Skin.all.firstIndex { $0.id == skin.id } ?? 0
        return (look % 1000 + 1000) % 1000 + i * 1000
    }
}

extension VillageStore {
    var skinStats: SkinStats {
        var s = SkinStats()
        s.tasks = lettersDelivered
        s.focusMinutes = focusMinutes
        s.sessions = focusSessions
        s.notes = pages.count
        s.habitChecks = habits.reduce(0) { $0 + $1.doneDays.count }
        s.habitStreak = habits.map { Self.longestRun(Set($0.doneDays)) }.max() ?? 0
        s.dayStreak = max(streak, Self.longestRun(activeDays))
        s.treats = treatsBaked
        s.together = togetherSessions
        s.bikeFixed = bikeFixed
        return s
    }

    /// The most days in a row in a set of "yyyy-MM-dd" keys.
    private static let runFormatter: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    static func longestRun(_ days: Set<String>) -> Int {
        let f = runFormatter
        let numbers = days.compactMap { f.date(from: $0).map { Int($0.timeIntervalSince1970 / 86_400) } }.sorted()
        var best = 0, run = 0, last: Int?
        for n in numbers {
            run = (last.map { n == $0 + 1 } ?? false) ? run + 1 : 1
            best = max(best, run)
            last = n
        }
        return best
    }
}

/// Which skins you own and which one you're wearing, kept on this phone.
@MainActor @Observable
final class Closet {
    static let shared = Closet()

    private(set) var owned: Set<String>
    private(set) var wearing: String
    /// Skins earned since you last opened the closet, so they can say "New".
    private(set) var fresh: Set<String>

    private init() {
        let d = UserDefaults.standard
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-resetSkins") {
            for k in ["skins.owned", "skins.fresh", "skins.wearing"] { d.removeObject(forKey: k) }
        }
        #endif
        owned = Set(d.stringArray(forKey: "skins.owned") ?? [])
        fresh = Set(d.stringArray(forKey: "skins.fresh") ?? [])
        wearing = d.string(forKey: "skins.wearing") ?? "default"
        #if DEBUG
        previewAll = ProcessInfo.processInfo.arguments.contains("-allSkins")
        if let i = ProcessInfo.processInfo.arguments.firstIndex(of: "-wearSkin"), i + 1 < ProcessInfo.processInfo.arguments.count {
            wearing = ProcessInfo.processInfo.arguments[i + 1]
        }
        #endif
        PlayerLook.wear(skin(wearing))
    }

    func skin(_ id: String) -> Skin { Skin.all.first { $0.id == id } ?? Skin.all[0] }

    /// Debug screenshots: show every skin as owned without saving that.
    private var previewAll = false

    func isOwned(_ skin: Skin) -> Bool {
        if previewAll { return true }
        if case .free = skin.unlock { return true }
        return owned.contains(skin.id)
    }

    /// Hands over every skin you've earned. Returns the new ones.
    @discardableResult
    func refresh(_ stats: SkinStats) -> [Skin] {
        let new = Skin.all.filter { !isOwned($0) && stats.met($0.unlock) }
        guard !new.isEmpty else { return [] }
        owned.formUnion(new.map(\.id))
        fresh.formUnion(new.map(\.id))
        save()
        return new
    }

    func wear(_ skin: Skin) {
        guard isOwned(skin) else { return }
        wearing = skin.id
        PlayerLook.wear(skin)
        save()
    }

    func seen() {
        guard !fresh.isEmpty else { return }
        fresh = []
        save()
    }

    private func save() {
        let d = UserDefaults.standard
        d.set(Array(owned), forKey: "skins.owned")
        d.set(Array(fresh), forKey: "skins.fresh")
        d.set(wearing, forKey: "skins.wearing")
    }
}

// MARK: - The catalog

extension Skin {
    // Shared colours.
    private static let cream = Color(hex: 0xFFF6E5)
    private static let white = Color(hex: 0xF4F7FB)
    private static let gold = Color(hex: 0xF2C14E)
    private static let red = Color(hex: 0xD9534F)
    private static let navy = Color(hex: 0x2B3A63)

    /// A hood that wraps round your face, used by the hoodie and the animal onesies.
    private static func hood(_ top: [Int: String] = [:]) -> [Int: String] {
        var rows: [Int: String] = [
            1: "....kkkkkkkk....",
            2: "...kAAAAAAAAk...",
            3: "..kAAAAAAAAAAk..",
            4: ".kAABBBBBBBBAAk.",
            5: ".kA..........Ak.",
            6: ".kA..........Ak.",
            7: ".kA..........Ak.",
            8: ".kAA........AAk.",
            9: "..kA........Ak.."
        ]
        rows.merge(top) { _, new in new }
        return rows
    }

    static let all: [Skin] = [
        Skin(id: "default", name: "Default", rarity: .common, unlock: .free, overlay: [:], palette: [:]),

        Skin(id: "hoodie", name: "Hoodie", rarity: .common, unlock: .free,
             overlay: hood([
                11: "....AAACCAAA....",
                12: "...AAAACCAAAA...",
                13: "....ABBBBBBA...."
             ]),
             palette: ["A": Color(hex: 0xD9904A), "B": Color(hex: 0xB06E30), "C": cream]),

        Skin(id: "sweater", name: "Sweater", rarity: .common, unlock: .free,
             overlay: [
                11: "....BAAAAAAB....",
                12: "...AAWAAAAWAA...",
                13: "....AAAAAAAA...."
             ],
             palette: ["A": Color(hex: 0xC65F4A), "B": Color(hex: 0x9E4636), "W": cream]),

        Skin(id: "student", name: "Student", rarity: .common, unlock: .tasks(1),
             overlay: [
                5: "....FFF..FFF....",
                6: "....F.FFFF.F....",
                7: "....FFF..FFF....",
                11: "....NBNNNNBN....",
                12: "...NNBNNNNBNN...",
                13: "....NBNNNNBN...."
             ],
             palette: ["N": Color(hex: 0x4A6FA5), "B": Color(hex: 0x8E5A3B), "F": Color(hex: 0xA8805A)]),

        Skin(id: "barista", name: "Barista", rarity: .common, unlock: .sessions(1),
             overlay: [
                11: "....WAAAAAAW....",
                12: "...WWAAAAAAWW...",
                13: "....AAAYAAAA...."
             ],
             palette: ["A": Color(hex: 0x6B4A2E), "W": white, "Y": gold]),

        Skin(id: "raincoat", name: "Raincoat", rarity: .common, unlock: .tasks(3),
             overlay: [
                0: ".....kkkkkk.....",
                1: "....kAAAAAAk....",
                2: "...kAAAAAAAAk...",
                3: "..kABBBBBBBBAk..",
                4: "kAAAAAAAAAAAAAAk",
                11: "....AAAAAAAA....",
                12: "...AAAABBAAAA...",
                13: "....AAAAAAAA...."
             ],
             palette: ["A": gold, "B": Color(hex: 0xD9A441)]),

        Skin(id: "winter", name: "Winter", rarity: .uncommon, unlock: .sessions(5),
             overlay: [
                0: "......kWWk......",
                1: "....kkAAAAkk....",
                2: "...kAAAAAAAAk...",
                3: "...kABABABABk...",
                4: "..kWWWWWWWWWWk..",
                10: "...kAWAWAWAWk...",
                11: "....AWCCCCCC....",
                12: "...AWCCCCCCCC...",
                13: "....CCCCCCCC...."
             ],
             palette: ["A": Color(hex: 0xF49AC1), "B": Color(hex: 0xE07AA6), "W": cream, "C": Color(hex: 0xDCE4EC)]),

        Skin(id: "beach", name: "Beach", rarity: .uncommon, unlock: .focusMinutes(60),
             overlay: [
                6: "....LKKkkLKK....",
                11: "....AAFAAAAA....",
                12: "...AAAAAFAAAA...",
                13: "....FAAAAAFA....",
                14: "....EEE..EEE...."
             ],
             palette: ["K": Color(hex: 0x2B2233), "L": Color(hex: 0x6B6E9A), "A": Color(hex: 0xF49AC1),
                       "F": cream, "E": Color(hex: 0x4FB3BF)]),

        Skin(id: "gardener", name: "Gardener", rarity: .uncommon, unlock: .habitChecks(7),
             overlay: [
                1: "....kkkkkkkk....",
                2: "...kGGGGGGGGk...",
                3: "..kGGGGGGGGGGk..",
                4: ".kHHHHHHHHHHHHk.",
                11: "....SAAAAAAS....",
                12: "...SSAAAAAASS...",
                13: "....AAAPPAAA...."
             ],
             palette: ["G": Color(hex: 0x78B86A), "H": Color(hex: 0x4C8648), "S": Color(hex: 0xF2D9A0),
                       "A": Color(hex: 0x6E8B5E), "P": Color(hex: 0x56704A)]),

        Skin(id: "farmer", name: "Farmer", rarity: .uncommon, unlock: .habitStreak(3),
             overlay: [
                1: "....kkkkkkkk....",
                2: "...kAAAAAAAAk...",
                3: "...kBBBBBBBBk...",
                4: "kAAAAAAAAAAAAAAk",
                11: "....RORRRROR....",
                12: "...RROOOOOORR...",
                13: "....OOOOOOOO....",
                14: "....OOO..OOO...."
             ],
             palette: ["A": Color(hex: 0xE8C46A), "B": Color(hex: 0xC65F4A), "R": Color(hex: 0xC65F4A), "O": Color(hex: 0x5B7FB0)]),

        Skin(id: "chef", name: "Chef", rarity: .uncommon, unlock: .treats(10),
             overlay: [
                0: "....kkkkkkkk....",
                1: "...kWWWWWWWWk...",
                2: "...kWWWWWWWWk...",
                3: "...kWWWWWWWWk...",
                4: "..kGGGGGGGGGGk..",
                10: ".....RRRRRR.....",
                11: "....WWWRRWWW....",
                12: "...WWWkWWkWWW...",
                13: "....WWWWWWWW...."
             ],
             palette: ["W": white, "G": Color(hex: 0xC4C9D2), "R": red]),

        Skin(id: "artist", name: "Artist", rarity: .uncommon, unlock: .notes(3),
             overlay: [
                0: "........kk......",
                1: ".....kkkkkkk....",
                2: "....kRRRRRRRk...",
                3: "...kRRRRRRRRRk..",
                11: "....BBBBBBBB....",
                12: "...BBPBBYBBBB...",
                13: "....BBBBGBBB...."
             ],
             palette: ["R": Color(hex: 0xC65F4A), "B": Color(hex: 0x4A6FA5), "P": Color(hex: 0xF49AC1),
                       "Y": Color(hex: 0xFFE38A), "G": Color(hex: 0x8CC56C)]),

        Skin(id: "gamer", name: "Gamer", rarity: .uncommon, unlock: .dayStreak(3),
             overlay: [
                0: ".....kkkkkk.....",
                1: "....kPPPPPPk....",
                2: "...kP......Pk...",
                3: "..kP........Pk..",
                4: ".kP..........Pk.",
                5: "kPPk........kPPk",
                6: "kPPk........kPPk",
                7: ".kk..........kk.",
                11: "....DDDDDDDD....",
                12: "...DDDDDDDDDD...",
                13: "...kCCRCCBCCk..."
             ],
             palette: ["P": Color(hex: 0xF49AC1), "D": Color(hex: 0x5A4A6B), "C": Color(hex: 0x9AA0AE),
                       "R": red, "B": Color(hex: 0x4A6FA5)]),

        Skin(id: "business", name: "Business", rarity: .uncommon, unlock: .tasks(10),
             overlay: [
                11: "....DDWRRWDD....",
                12: "...DDDWRRWDDD...",
                13: "....DDDRRDDD....",
                14: "....DDD..DDD...."
             ],
             palette: ["D": Color(hex: 0x3A3A4E), "W": white, "R": red]),

        Skin(id: "bunny", name: "Bunny", rarity: .rare, unlock: .treats(25),
             overlay: hood([
                0: "...kWk....kWk...",
                1: "...kPk....kPk...",
                2: "...kAAAAAAAAk...",
                4: ".kAABBBBBBBBAAk.",
                11: "....AAAAAAAA....",
                12: "...AAABBBBAAA...",
                13: "....AAAAAAAA....",
                14: "....AAA..AAA...."
             ]),
             palette: ["A": Color(hex: 0xFBF4F2), "B": Color(hex: 0xF7B7CF), "W": Color(hex: 0xFBF4F2), "P": Color(hex: 0xF7B7CF)]),

        Skin(id: "doctor", name: "Doctor", rarity: .rare, unlock: .focusMinutes(300),
             overlay: [
                3: "......kMMk......",
                11: "....WKBBBBWW....",
                12: "...WWKBBBBWWW...",
                13: "....WWKKWWWW...."
             ],
             palette: ["W": white, "B": Color(hex: 0x7FB3D5), "K": Color(hex: 0x6B6E7A), "M": Color(hex: 0xC4C9D2)]),

        Skin(id: "scientist", name: "Scientist", rarity: .rare, unlock: .notes(10),
             overlay: [
                4: "..kkLLkkkkLLkk..",
                11: "....WWGGGGWW....",
                12: "...WWWGGGGWWW...",
                13: "....WWWWWWWW...."
             ],
             palette: ["L": Color(hex: 0xBFE3E8), "W": white, "G": Color(hex: 0x78B86A)]),

        Skin(id: "builder", name: "Builder", rarity: .rare, unlock: .bikeFixed,
             overlay: [
                1: ".....kkkkkk.....",
                2: "....kYYYYYYk....",
                3: "...kYYYWYYYYk...",
                4: ".kkYYYYYYYYYYkk.",
                11: "....OWOOOOWO....",
                12: "...OOWOOOOWOO...",
                13: "....OOOOOOOO....",
                14: "....JJJ..JJJ...."
             ],
             palette: ["Y": gold, "W": Color(hex: 0xFFE38A), "O": Color(hex: 0xF4845F), "J": Color(hex: 0x4A6FA5)]),

        Skin(id: "explorer", name: "Explorer", rarity: .rare, unlock: .dayStreak(7),
             overlay: [
                1: "....kkkkkkkk....",
                2: "...kAAAAAAAAk...",
                3: "...kBBBBBBBBk...",
                4: "kkAAAAAAAAAAAAkk",
                11: "....CBCCCCCC....",
                12: "...CCCBCCDCCC...",
                13: "....CCCCBCCC...."
             ],
             palette: ["A": Color(hex: 0xC9A27A), "B": Color(hex: 0x6B4A2E), "C": Color(hex: 0x7A8A4E), "D": Color(hex: 0x5A6A3A)]),

        Skin(id: "sailor", name: "Sailor", rarity: .rare, unlock: .habitStreak(7),
             overlay: [
                1: "....kkkkkkkk....",
                2: "...kWWWWWWWWk...",
                3: "...kWWWYYWWWk...",
                4: "..kNNNNNNNNNNk..",
                11: "....NNWWWWNN....",
                12: "...WWWRRWWWWW...",
                13: "....WWWWWWWW....",
                14: "....NNN..NNN...."
             ],
             palette: ["W": white, "Y": gold, "N": navy, "R": red]),

        Skin(id: "pilot", name: "Pilot", rarity: .rare, unlock: .sessions(25),
             overlay: [
                1: ".....kkkkkk.....",
                2: "....kAAAAAAk....",
                3: "...kLLkAAkLLk...",
                4: "..kAAAAAAAAAAk..",
                5: "..kA........Ak..",
                6: "...A........A...",
                7: "...A........A...",
                10: ".....WWWWWW.....",
                11: "....WAAAAAAA....",
                12: "...AWAAAAAAAA...",
                13: "....AAAAAAAA...."
             ],
             palette: ["A": Color(hex: 0x8E5A3B), "L": Color(hex: 0x7FB3D5), "W": white]),

        Skin(id: "samurai", name: "Samurai", rarity: .rare, unlock: .tasks(25),
             overlay: [
                0: "......kHHk......",
                3: "...kWWWWRWWWkWW.",
                11: "..kRRRRRRRRRRk..",
                12: "..RRYRRRRRRYRR..",
                13: "....DDDDDDDD....",
                14: "....DDD..DDD...."
             ],
             palette: ["H": Color(hex: 0xE07A5F), "W": cream, "R": Color(hex: 0xC65F4A), "Y": gold, "D": Color(hex: 0x3D3F63)]),

        Skin(id: "ninja", name: "Ninja", rarity: .epic, unlock: .focusMinutes(600),
             overlay: [
                2: "....kAAAAAAk....",
                3: "...kAAAAAAAAk.R.",
                4: "..kRRRRRRRRRRkRR",
                5: "..kA........Ak..",
                6: "..kA........Ak..",
                7: "..kAAAAAAAAAAk..",
                8: "..kAAAAAAAAAAk..",
                9: "...kAAAAAAAAk...",
                11: "....AAAAAAAA....",
                12: "...AAAAAAAAAA...",
                13: "....RRRRRRRR....",
                14: "....AAA..AAA...."
             ],
             palette: ["A": Color(hex: 0x2B2233), "R": Color(hex: 0xC65F4A)]),

        Skin(id: "knight", name: "Knight", rarity: .epic, unlock: .tasks(50),
             overlay: [
                0: "......kRRk......",
                1: "....kkkkkkkk....",
                2: "...kAAAAAAAAk...",
                3: "..kAAAAAAAAAAk..",
                4: "..kBBBBBBBBBBk..",
                5: "...A........A...",
                6: "...A........A...",
                7: "...A........A...",
                11: "..R.AAAAAAAA.R..",
                12: ".kRAAAABBAAAARk.",
                13: ".kR.AAAAAAAA.Rk.",
                14: ".kRR........RRk.",
                15: ".kkk........kkk."
             ],
             palette: ["A": Color(hex: 0xC4C9D2), "B": Color(hex: 0x8A93A3), "R": Color(hex: 0xC65F4A)]),

        Skin(id: "wizard", name: "Wizard", rarity: .epic, unlock: .focusMinutes(1000),
             overlay: [
                0: ".......kkk......",
                1: ".....kAAAAk.....",
                2: "....kAAAAAAk....",
                3: "...kAAAAYAAAk...",
                4: "kBBBBBBBBBBBBBBk",
                11: "....AAAAAAAA....",
                12: "...AAAYAAAAAA...",
                13: "....AAAAAAAA....",
                14: "....AAAAAAAA...."
             ],
             palette: ["A": Color(hex: 0x8E5AC8), "B": Color(hex: 0x6B3FA0), "Y": Color(hex: 0xFFE38A)]),

        Skin(id: "superhero", name: "Superhero", rarity: .epic, unlock: .dayStreak(14),
             overlay: [
                6: "...KK.KKKK.KK...",
                11: "..R.BBBBBBBB.R..",
                12: ".kRBBBBYYBBBBRk.",
                13: ".kR.BBBBBBBB.Rk.",
                14: ".kRRBBB..BBBRRk.",
                15: ".kkk........kkk."
             ],
             palette: ["K": Color(hex: 0x2B3A63), "B": Color(hex: 0x4A6FA5), "Y": gold, "R": red]),

        Skin(id: "astronaut", name: "Astronaut", rarity: .epic, unlock: .sessions(50),
             overlay: astronautRows,
             palette: ["W": white, "G": Color(hex: 0xBFE3E8), "V": Color(hex: 0xC4C9D2), "R": red, "B": Color(hex: 0x4A6FA5)]),

        Skin(id: "alien", name: "Alien", rarity: .epic, unlock: .together(3),
             overlay: hood([
                0: "..kYk......kYk..",
                1: "...kkkkkkkkkk...",
                11: "....AAAAAAAA....",
                12: "...AAAABBAAAA...",
                13: "....AAAAAAAA...."
             ]),
             palette: ["A": Color(hex: 0x8CC56C), "B": Color(hex: 0x5E9E58), "Y": Color(hex: 0xFFE38A)]),

        Skin(id: "dinosaur", name: "Dinosaur", rarity: .legendary, unlock: .habitStreak(30),
             overlay: hood([
                0: ".....kOk.kOk....",
                1: "...kkkkkkkkkk...",
                2: "...kAWkAAWkAk...",
                4: ".kAWWWWWWWWWWAk.",
                11: "....AAYYYYAA....",
                12: "...AAAYYYYAAA...",
                13: "....AAYYYYAA...."
             ]),
             palette: ["A": Color(hex: 0x5E9E58), "B": Color(hex: 0x4C8648), "W": cream, "Y": Color(hex: 0xF2D9A0), "O": Color(hex: 0xF4845F)]),

        Skin(id: "royal", name: "Royal", rarity: .legendary, unlock: .tasks(100),
             overlay: [
                0: "...kk..kk..kk...",
                1: "...kYkkYYkkYk...",
                2: "...kYYYYYYYYk...",
                3: "...kYRYYBYRYk...",
                11: "...FFFFFFFFFF...",
                12: "...RRRRYYRRRR...",
                13: "....RRRRRRRR...."
             ],
             palette: ["Y": gold, "R": Color(hex: 0xC2402F), "B": Color(hex: 0x4A6FA5), "F": cream]),

        Skin(id: "angel", name: "Angel", rarity: .legendary, unlock: .dayStreak(30),
             overlay: [
                0: ".....YYYYYY.....",
                9: ".kk..........kk.",
                10: "kEEk........kEEk",
                11: "kEEkWWWWWWWWkEEk",
                12: "kEEkWWWYYWWWkEEk",
                13: ".kk.WWWWWWWW.kk."
             ],
             palette: ["Y": Color(hex: 0xFFE38A), "E": Color(hex: 0xFFFFFF), "W": Color(hex: 0xF4EBC8)]),

        // Seasonal sets.
        Skin(id: "festival", name: "Festival", rarity: .rare, unlock: .season([3, 4], "spring (March or April)"), set: "Festival Set",
             overlay: [
                1: "...........P....",
                2: "..........PYP...",
                3: "...........P....",
                11: "....PPPWWPPP....",
                12: "...PPPPWPPPPP...",
                13: "....OOOOOOOO....",
                14: "....PPP..PPP...."
             ],
             palette: ["P": Color(hex: 0xF7B7CF), "Y": Color(hex: 0xFFE38A), "W": cream, "O": Color(hex: 0xC2577A)]),

        Skin(id: "halloween", name: "Halloween", rarity: .epic, unlock: .season([10], "October"), set: "Halloween Set",
             overlay: [
                0: ".......kGk......",
                1: "....kOOOOOOk....",
                2: "...kOOOOOOOOk...",
                3: "..kOkOOOOOOkOk..",
                4: "..kOOOkkkkOOOk..",
                11: "....DDDOODDD....",
                12: "...DDDDOODDDD...",
                13: "....DDDDDDDD...."
             ],
             palette: ["G": Color(hex: 0x5E9E58), "O": Color(hex: 0xE8873A), "D": Color(hex: 0x3A2A3E)]),

        Skin(id: "christmas", name: "Christmas", rarity: .epic, unlock: .season([12], "December"), set: "Christmas Set",
             overlay: [
                0: "............kWk.",
                1: ".....kkkkkkkRk..",
                2: "....kRRRRRRRk...",
                3: "...kRRRRRRRRk...",
                4: "..kWWWWWWWWWWk..",
                11: "....RRRWWRRR....",
                12: "...RRRRWWRRRR...",
                13: "....KKKYKKKK....",
                14: "....RRR..RRR...."
             ],
             palette: ["W": Color(hex: 0xFFFFFF), "R": red, "K": Color(hex: 0x2B2233), "Y": gold]),

        Skin(id: "space", name: "Space Cadet", rarity: .legendary, unlock: .focusMinutes(3000), set: "Space Set",
             overlay: astronautRows,
             palette: ["W": Color(hex: 0xC9B8F2), "G": Color(hex: 0xFFE38A), "V": Color(hex: 0x8E7AC8), "R": Color(hex: 0xFFE38A), "B": Color(hex: 0x3D3F63)])
    ]

    /// A round helmet with your face behind the glass, and a suit.
    private static let astronautRows: [Int: String] = [
        0: "....kkkkkkkk....",
        1: "...kWWWWWWWWk...",
        2: "..kWG.......Wk..",
        3: ".kW..........Wk.",
        4: ".kW..........Wk.",
        5: ".kW..........Wk.",
        6: ".kW..........Wk.",
        7: ".kW..........Wk.",
        8: ".kWW........WWk.",
        9: "..kWW......WWk..",
        10: "...kWWWWWWWWk...",
        11: "....WWWWWWWW....",
        12: "...WWWRRBBWWW...",
        13: "...VWWWWWWWWV...",
        14: "....WWW..WWW...."
    ]
}
