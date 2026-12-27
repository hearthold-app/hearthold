import QuickLook
import SwiftUI

/// The page of the box, and the questions of the application about notifications.
struct HomeScreen: View {
    let box: Box
    let failed: (Problem) -> Void
    let left: () -> Void
    @Environment(\.scenePhase) private var phase
    @State private var version = 0
    @State private var changing = false
    @State private var said: Said?
    @State private var paper: URL?
    @State private var opening = false
    @State private var noPaper = false

    private enum Said { case on, denied, failed }

    var body: some View {
        HomePage(box: box, failed: failed, left: left, notices: { if Notices.on { changing = true } else { turnOn() } }, paper: open, version: version)
            .ignoresSafeArea(edges: .bottom)
            .background(Color("Page").ignoresSafeArea())
            .overlay { if opening { ProgressView().controlSize(.large).padding(24).background(.regularMaterial, in: .rect(cornerRadius: 16)) } }
            .quickLookPreview($paper)
            .onChange(of: paper) { if paper == nil { Paper.clear() } }
            .alert("This paper cannot be opened", isPresented: $noPaper) { Button("OK", role: .cancel) {} } message: { Text("The box did not give it. Try again in a moment.") }
            .task(id: phase) {
                if phase == .active { await Notices.look(box) } else if phase == .background { Notices.schedule() }
            }
            .confirmationDialog("Notifications are on", isPresented: $changing, titleVisibility: .visible) {
                Button("Turn off", role: .destructive) { Task { await Notices.end(box); version += 1 } }
                Button("Turn on again") { turnOn() }   // the box may have forgotten
                Button("Cancel", role: .cancel) {}
            } message: { limits }
            .alert(title, isPresented: Binding { said != nil } set: { if !$0 { said = nil } }, presenting: said) { s in
                if s == .denied { Button("Open Settings") { if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) } } }
                Button("OK", role: .cancel) { if s == .on { Task { await Notices.look(box) } } }
            } message: { s in
                switch s {
                case .on: limits
                case .denied: Text("Allow notifications for Hearthold in the settings of the phone, then try again.")
                case .failed: Text("The box did not answer. Nothing was changed.")
                }
            }
    }

    private func open(_ id: Int) {
        guard !opening, paper == nil else { return }
        opening = true
        Task {
            defer { opening = false }
            do { paper = try await Paper.fetch(id, from: box) } catch { noPaper = true }
        }
    }

    private var title: LocalizedStringKey {
        switch said {
        case .denied: "The phone refuses notifications"
        case .failed: "The box cannot be reached"
        default: "Notifications are on"
        }
    }

    /// Said each time, since nobody can promise better without going through the servers of Apple.
    private var limits: Text {
        UIApplication.shared.backgroundRefreshStatus == .available
            ? Text("The iPhone decides when Hearthold may look: a message can come hours late, or only when you open the application. Do not close it by swiping it away: it would not look any more until you open it.")
            : Text("The iPhone does not let Hearthold look by itself (Settings → General → Background App Refresh). Messages will come only when you open the application.")
    }

    private func turnOn() {
        Task {
            switch await Notices.start(box) {
            case .done: said = .on; version += 1
            case .denied: said = .denied
            case .failed: said = .failed
            }
        }
    }
}
