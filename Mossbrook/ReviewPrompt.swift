import Foundation
import StoreKit
import UIKit

/// Asks for an App Store rating right after a happy moment (a finished focus session,
/// every plant watered, a bike part found), but only for people who already like the town:
/// at least 3 happy moments, 3 different active days, never mid-focus or mid-story,
/// at most once per app version and no more than every 60 days. Apple adds its own limit
/// of 3 prompts a year on top of this.
enum ReviewPrompt {
    private static let defaults = UserDefaults.standard
    private static let momentsKey = "reviewHappyMoments"
    private static let lastAskedKey = "reviewLastAsked"
    private static let versionKey = "reviewLastVersion"

    /// One request at a time, even if two good things happen together.
    private static var waiting = false

    static let minMoments = 3
    static let minActiveDays = 3
    static let minDaysBetween = 60.0

    private static var appVersion: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "?"
    }

    /// For testing: launch with `-reviewPromptTest` to skip the counters (debug builds only).
    private static var testing: Bool {
        #if DEBUG
        return ProcessInfo.processInfo.arguments.contains("-reviewPromptTest")
        #else
        return false
        #endif
    }

    /// Set once someone qualifies; cleared when the prompt is shown. A story scene or a
    /// focus session holds it until they're done, so the moment isn't lost.
    private static var owed = false

    /// Call when something good just happened.
    static func happyMoment(_ store: VillageStore) {
        let moments = defaults.integer(forKey: momentsKey) + 1
        defaults.set(moments, forKey: momentsKey)
        if testing || shouldAsk(store, moments: moments) { owed = true }
        askIfOwed(store, after: 2.5)
    }

    /// Call when a story scene closes: finishing a chapter is a lovely moment to ask.
    static func storyFinished(_ store: VillageStore) {
        askIfOwed(store, after: 1.2)
    }

    private static func askIfOwed(_ store: VillageStore, after delay: Double) {
        guard owed, !waiting else { return }
        waiting = true
        // Let the villager's toast (or the scene closing) land first, then ask.
        Task { @MainActor in
            try? await Task.sleep(for: .seconds(delay))
            waiting = false
            guard owed, store.activeFocus == nil, store.pendingEvent == nil, !store.showTour,
                  let scene = UIApplication.shared.connectedScenes
                    .first(where: { $0.activationState == .foregroundActive }) as? UIWindowScene
            else {
                log("waiting: focus \(store.activeFocus != nil), story \(store.pendingEvent != nil), tour \(store.showTour)")
                return
            }
            log("asking for a rating")
            owed = false
            AppStore.requestReview(in: scene)
            defaults.set(Date(), forKey: lastAskedKey)
            defaults.set(appVersion, forKey: versionKey)
        }
    }

    private static func log(_ message: String) {
        #if DEBUG
        print("ReviewPrompt:", message)
        #endif
    }

    private static func shouldAsk(_ store: VillageStore, moments: Int) -> Bool {
        guard moments >= minMoments,
              store.activeDays.count >= minActiveDays,
              store.tourDone,
              defaults.string(forKey: versionKey) != appVersion
        else { return false }
        if let last = defaults.object(forKey: lastAskedKey) as? Date,
           Date().timeIntervalSince(last) < minDaysBetween * 86_400 {
            return false
        }
        return true
    }
}
