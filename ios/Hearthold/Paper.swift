import Foundation

/// The file of a paper, only for as long as it is on the screen: deleted when it is closed, and again when the application starts.
enum Paper {
    private static var folder: URL { FileManager.default.temporaryDirectory.appending(path: "papers", directoryHint: .isDirectory) }
    /// What the server may give (src/papers.mjs), and nothing else.
    static let kinds = ["application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"]

    static func clear() { try? FileManager.default.removeItem(at: folder) }

    @MainActor static func fetch(_ id: Int, from box: Box) async throws -> URL {
        let (file, type) = try await box.file(box.home.appending(path: "paper-file").appending(queryItems: [URLQueryItem(name: "id", value: String(id))]))
        defer { try? FileManager.default.removeItem(at: file) }
        guard let kind = kinds[type ?? ""] else { throw PairError.unreachable }
        clear()
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.protectionKey: FileProtectionType.complete])
        let to = folder.appending(path: "Hearthold-\(id).\(kind)")
        try FileManager.default.moveItem(at: file, to: to)
        try FileManager.default.setAttributes([.protectionKey: FileProtectionType.complete], ofItemAtPath: to.path(percentEncoded: false))
        return to
    }
}
