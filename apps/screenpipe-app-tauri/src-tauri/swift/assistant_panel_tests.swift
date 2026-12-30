// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
// swiftc assistant_panel.swift assistant_panel_tests.swift -o /tmp/panel-test && /tmp/panel-test
import AppKit

@main
enum AssistantPanelTests {
    static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.prohibited)
        DispatchQueue.global().async {
            for _ in 0..<100 {
                autoreleasepool {
                    let existing = DispatchQueue.main.sync { Set(NSApp.windows.map(ObjectIdentifier.init)) }
                    precondition(assistantPanel(0, 0, 0, nil) == 1)
                    DispatchQueue.main.sync {
                        guard let panel = NSApp.windows.compactMap({ $0 as? AssistantPanel }).first(where: { !existing.contains(ObjectIdentifier($0)) }) else {
                            fatalError("No panel")
                        }
                        panel.alphaValue = 0
                        panel.ignoresMouseEvents = true
                        precondition(!panel.canBecomeKey && !panel.canBecomeMain)
                        precondition(panel.collectionBehavior.contains(.fullScreenAuxiliary))
                        precondition(panel.collectionBehavior.contains(.canJoinAllSpaces))
                        precondition(!panel.hidesOnDeactivate)
                    }
                    precondition(assistantPanel(1, -32000, -32000, nil) == 1)
                    precondition(assistantPanel(2, 0, 0, nil) == 1)
                    for text in ["Typing your question…", "Review your question and send", "Returning to Screenpipe…"] {
                        precondition(assistantPanel(4, 0, 0, text) == 1)
                    }
                    precondition(assistantPanel(3, 0, 0, nil) == 1)
                    precondition(assistantPanel(2, 0, 0, nil) == 1)
                    DispatchQueue.main.sync {
                        NSApp.windows.compactMap({ $0 as? AssistantPanel }).first(where: { $0.isVisible })?.cancelGuide()
                    }
                    precondition(assistantPanel(7, 0, 0, nil) == 0)
                    precondition(assistantPanel(5, 0, 0, nil) == 0)
                }
            }
            print("100 panel lifecycle and cancellation tests passed")
            exit(0)
        }
        app.run()
    }
}
