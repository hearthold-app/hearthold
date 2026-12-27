import XCTest

/// The whole way, against ios/ci/box.mjs: the code, the page of the box, and what must be refused. The pictures come out of the CI.
final class PairUITests: XCTestCase {
    private let app = XCUIApplication()
    private var folder = ""

    override func setUpWithError() throws {
        continueAfterFailure = false
        folder = try XCTUnwrap(ProcessInfo.processInfo.environment["BOX_FOLDER"])
        app.launchArguments = ["-forget", "-AppleLanguages", "(fr)", "-AppleLocale", "fr_FR"]
        app.launch()
    }

    override func tearDown() { picture("end-\(name.filter { $0.isLetter })") }

    private func current() throws -> String { try String(contentsOfFile: folder + "/link.txt", encoding: .utf8) }
    /// A code just made: it lasts 5 minutes, and a slow machine needs some of them.
    private func link() throws -> String {
        try FileManager.default.removeItem(atPath: folder + "/link.txt")
        until("the box makes a code") { FileManager.default.fileExists(atPath: folder + "/link.txt") }
        return try current()
    }

    private func picture(_ name: String) {
        let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        a.name = name
        a.lifetime = .keepAlways
        add(a)
    }

    private func connect(_ link: String) {
        let field = app.textFields["link"]
        XCTAssertTrue(field.waitForExistence(timeout: 20))
        // On a slow machine the keyboard may come long after the tap.
        for _ in 0..<6 {
            field.tap()
            let ready = XCTNSPredicateExpectation(predicate: NSPredicate(format: "hasKeyboardFocus == true"), object: field)
            if XCTWaiter.wait(for: [ready], timeout: 10) == .completed { break }
        }
        field.typeText(link + "\n")
    }

    private var page: XCUIElement { app.webViews.firstMatch }
    private var house: XCUIElement { page.links["Maison"] }   // the last tab
    private var leave: XCUIElement { page.buttons["Ne plus relier cet appareil"] }
    private func reach(_ e: XCUIElement, _ what: String) {
        XCTAssertTrue(e.waitForExistence(timeout: 40), what)
        for _ in 0..<8 where !e.isHittable { app.swipeUp() }
    }

    func testConnectsStaysConnectedAndLeaves() throws {
        XCTAssertTrue(app.staticTexts["Reliez votre box"].waitForExistence(timeout: 20))
        picture("1-connect")
        try connect(link())
        XCTAssertTrue(house.waitForExistence(timeout: 120), "the page of the box, with this phone connected")
        picture("2-home")

        app.terminate()
        app.launchArguments.removeAll { $0 == "-forget" }
        app.launch()
        XCTAssertTrue(house.waitForExistence(timeout: 120), "still connected after closing the application")
        house.tap()
        reach(leave, "the end of the last tab")
        picture("3-house")
        leave.tap()
        let sure = page.buttons["Toucher encore pour confirmer"]
        XCTAssertTrue(sure.waitForExistence(timeout: 5))
        sure.tap()
        XCTAssertTrue(app.textFields["link"].waitForExistence(timeout: 20), "disconnected: a new code is asked for")
    }

    /// What the box keeps about the notifications of the phones connected in these tests.
    private func told() -> [[String: Any]] {
        let push = URL(fileURLWithPath: folder + "/state/push")
        return ((try? FileManager.default.contentsOfDirectory(at: push, includingPropertiesForKeys: nil)) ?? []).filter { $0.pathExtension == "json" && $0.lastPathComponent != "keys.json" }
            .compactMap { (try? Data(contentsOf: $0)).flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] } }
    }
    private func until(_ what: String, _ ok: () -> Bool) {
        for _ in 0..<40 { if ok() { return }; Thread.sleep(forTimeInterval: 0.5) }
        XCTFail(what)
    }

    /// The application open; being woken by iOS cannot be tried in the simulator.
    func testNotifications() throws {
        try connect(link())
        XCTAssertTrue(house.waitForExistence(timeout: 120))
        house.tap()
        let on = page.links["Activer sur cet appareil"]
        reach(on, "the page knows it is in the application")
        on.tap()
        let system = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let allow = system.buttons.matching(NSPredicate(format: "label IN {'Allow', 'Autoriser'}")).firstMatch
        if allow.waitForExistence(timeout: 20) { allow.tap() }   // asked once only
        let said = app.alerts["Les notifications sont activées"]
        XCTAssertTrue(said.waitForExistence(timeout: 20))
        picture("5-notifications-on")
        XCTAssertEqual(told().count, 1, "the box knows")
        said.buttons["OK"].tap()
        // The banner stays six seconds, and the slow machine of the tests may look too late: the list of the phone keeps the message.
        let banner = system.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'à surveiller'")).firstMatch
        if !banner.waitForExistence(timeout: 20) {
            system.coordinate(withNormalizedOffset: CGVector(dx: 0.25, dy: 0.002)).press(forDuration: 0.1, thenDragTo: system.coordinate(withNormalizedOffset: CGVector(dx: 0.25, dy: 0.9)))
            XCTAssertTrue(banner.waitForExistence(timeout: 20), "the message of the box")
        }
        picture("6-message")
        XCUIDevice.shared.press(.home)
        app.activate()
        until("the box is told that it was shown") { !((told().first?["sent"] as? [String: Any]) ?? [:]).isEmpty }

        let change = page.links["Modifier"]
        reach(change, "the page says that they are on")
        until("the banner is gone") { !banner.exists }
        change.tap()
        let off = app.buttons["Couper"].firstMatch
        // Seen twice: the first tap does nothing. A second one that works: the page was drawn again under the finger.
        // One that does nothing either: the question is stuck in the application, and this must fail.
        if !off.waitForExistence(timeout: 15) {
            print("NOTE: the first tap on « Modifier » did nothing")
            picture("7-first-tap-lost")
            change.tap()
            XCTAssertTrue(off.waitForExistence(timeout: 20), "the question is stuck: a second tap does nothing either")
        }
        picture("7-change")
        off.tap()
        XCTAssertTrue(on.waitForExistence(timeout: 20), "the page says that they are off")
        XCTAssertEqual(told().count, 0, "the box forgets")
    }

    /// The file of a paper, that Safari could not have: it does not hold the key of this phone.
    func testOpensAPaper() throws {
        try connect(link())
        XCTAssertTrue(house.waitForExistence(timeout: 120))
        house.tap()
        let papers = page.links.matching(NSPredicate(format: "label CONTAINS 'Tout est rangé ici' OR label CONTAINS 'Papiers'")).firstMatch
        reach(papers, "the room of the papers")
        papers.tap()
        let one = page.links.matching(NSPredicate(format: "label CONTAINS 'Avenant contrat habitation'")).firstMatch
        reach(one, "the last papers")
        one.tap()
        let open = page.links["Ouvrir le papier"]
        reach(open, "the paper")
        open.tap()
        // Shown by another process of iOS: found by the name of the file, or by its words.
        let shown = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Hearthold-113' OR label CONTAINS 'essai 113' OR identifier CONTAINS 'Hearthold-113'")).firstMatch
        // The first preview of a new simulator took 45 seconds, and a question asked meanwhile may get no answer at all.
        Thread.sleep(forTimeInterval: 30)
        let there = shown.waitForExistence(timeout: 90)
        picture("8-paper")
        if !there { let a = XCTAttachment(string: app.debugDescription); a.name = "tree"; a.lifetime = .keepAlways; add(a) }
        XCTAssertTrue(there, "the paper is on the screen")
        XCTAssertEqual(app.state, .runningForeground, "not in Safari")
        // iOS 26 says « fermer », others « OK » or « Terminé »: by its name for the tests first.
        let done = app.buttons.matching(NSPredicate(format: "identifier == 'QLOverlayDoneButtonAccessibilityIdentifier' OR label IN[c] {'OK', 'Terminé', 'Done', 'Fermer', 'Close'}")).firstMatch
        XCTAssertTrue(done.waitForExistence(timeout: 10), "the button that closes the paper")
        done.tap()
        XCTAssertTrue(open.waitForExistence(timeout: 20), "back to the page")
    }

    func testAnotherBoxGetsNothing() throws {
        let link = try link()
        connect(link.replacingOccurrences(of: ":8444", with: ":8445"))
        let error = app.staticTexts["error"]
        XCTAssertTrue(error.waitForExistence(timeout: 40))
        // The first test of a new simulator: it may give up after 15 seconds, before it has seen the certificate. Asked again, as a person would.
        for _ in 0..<2 where error.label.contains("injoignable") {
            XCTAssertEqual(try current(), link, "the code was not used")
            app.buttons["connect"].tap()
            Thread.sleep(forTimeInterval: 20)
            XCTAssertTrue(error.waitForExistence(timeout: 40))
        }
        XCTAssertTrue(error.label.contains("n’est pas la box"), error.label)
        XCTAssertEqual(try current(), link, "the code was not used")
        picture("4-refused")
    }

    /// Only for the boards of screens: not kept.
    func testBoards() throws {
        XCTAssertTrue(app.staticTexts["Reliez votre box"].waitForExistence(timeout: 20))
        Thread.sleep(forTimeInterval: 2); picture("b1-connect")
        try connect(link().replacingOccurrences(of: ":8444", with: ":8499"))
        _ = app.staticTexts["error"].waitForExistence(timeout: 40); picture("b2-unreachable")
        app.terminate(); app.launch()
        try connect(link())
        XCTAssertTrue(house.waitForExistence(timeout: 120))
        Thread.sleep(forTimeInterval: 4); picture("b3-home")
        app.swipeUp(); Thread.sleep(forTimeInterval: 2); picture("b4-home-below")
        house.tap(); Thread.sleep(forTimeInterval: 3); picture("b5-house")
        app.swipeUp(); Thread.sleep(forTimeInterval: 2); picture("b6-house-below")
    }
}
