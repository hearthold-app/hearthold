import XCTest
@testable import Hearthold

final class PageTests: XCTestCase {
    /// The page follows the letters of the phone, and always keeps the width it was made for.
    func testZoom() {
        XCTAssertEqual(PageView.zoom(scale: 1, width: 390), 1)
        XCTAssertEqual(PageView.zoom(scale: 1.65, width: 390), 1.65)
        XCTAssertEqual(PageView.zoom(scale: 3.1, width: 390), 2)
        XCTAssertEqual(PageView.zoom(scale: 3.1, width: 320), 320 / 187, accuracy: 0.001)
        XCTAssertEqual(PageView.zoom(scale: 0.5, width: 390), 0.85)
    }
}
