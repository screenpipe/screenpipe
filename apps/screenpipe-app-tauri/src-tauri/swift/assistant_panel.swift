// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import AppKit

// Own a real non-activating panel from initialization through teardown.
// No NSWindow class mutation or WebKit lifetime crossing.
final class AssistantPanel: NSPanel {
    private let label = NSTextField(labelWithString: "Preparing your question…")
    private let dismiss = NSButton(title: "×", target: nil, action: nil)
    private let mark = NSImageView()
    var cancelled = false
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }

    init() {
        super.init(contentRect: NSRect(x: 0,y: 0,width: 422,height: 54),
                   styleMask: [.nonactivatingPanel, .borderless], backing: .buffered, defer: false)
        isReleasedWhenClosed = false
        hidesOnDeactivate = false
        isOpaque = false
        backgroundColor = .clear
        level = NSWindow.Level(rawValue: 1002)
        collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]
        let body = NSView(frame: NSRect(x: 0,y: 0,width: 422,height: 54))
        body.wantsLayer = true
        body.layer?.cornerRadius = 27
        body.layer?.backgroundColor = NSColor(calibratedWhite: 0.10, alpha: 0.98).cgColor
        contentView = body
        mark.frame = NSRect(x: 16,y: 14,width: 26,height: 26)
        mark.image = NSApp.applicationIconImage
        mark.imageScaling = .scaleProportionallyUpOrDown
        body.addSubview(mark)
        label.frame = NSRect(x: 52,y: 16,width: 258,height: 22)
        label.textColor = .white
        label.font = .systemFont(ofSize: 14,weight: .medium)
        body.addSubview(label)
        dismiss.isBordered = false
        dismiss.target = self
        dismiss.action = #selector(cancelGuide)
        body.addSubview(dismiss)
        update(label.stringValue)
    }

    func update(_ message: String) {
        if label.stringValue == message && dismiss.frame.width > 0 { return }
        label.stringValue = message
        let returning = message.hasPrefix("Returning")
        dismiss.frame = NSRect(x: returning ? 308 : 372,y: 9,width: returning ? 104 : 36,height: 36)
        let title = returning ? "Cancel return" : "×"
        dismiss.setAccessibilityLabel(returning ? title : "Dismiss guide")
        dismiss.attributedTitle = NSAttributedString(string: title, attributes: [
            .foregroundColor: NSColor.white, .font: NSFont.systemFont(ofSize: returning ? 13 : 20)])
        mark.wantsLayer = true
        mark.layer?.removeAnimation(forKey: "typing")
        if message.hasPrefix("Review") && !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion {
            let pulse = CABasicAnimation(keyPath: "transform.scale")
            pulse.fromValue = 0.94
            pulse.toValue = 1.16
            pulse.duration = 0.36
            pulse.autoreverses = true
            pulse.repeatCount = 2
            mark.layer?.add(pulse, forKey: "typing")
        }
    }
    @objc func cancelGuide() { cancelled = true; orderOut(nil) }
}

private var guidePanel: AssistantPanel?
// Called from the handoff worker. All AppKit state stays on the main queue.
@_cdecl("sp_assistant_panel")
public func assistantPanel(_ op: Int32, _ x: Int32, _ y: Int32, _ text: UnsafePointer<CChar>?) -> Int32 {
    let message = text.map { String(cString: $0) }
    let perform: () -> Int32 = {
        if op == 0 { guidePanel = AssistantPanel() }
        guard let panel = guidePanel else { return 0 }
        if op == 5 { panel.close(); guidePanel = nil; return 0 }
        guard !panel.cancelled else { return 0 }
        switch op {
        case 1:
            let height = NSScreen.screens.first?.frame.height ?? 0
            panel.setFrameTopLeftPoint(NSPoint(x: CGFloat(x),y: height - CGFloat(y)))
        case 2: panel.orderFrontRegardless()
        case 3: panel.orderOut(nil)
        case 4: if let message { panel.update(message) }
        case 6: return panel.isVisible ? 1 : 0
        default: break
        }
        return 1
    }
    return Thread.isMainThread ? perform() : DispatchQueue.main.sync(execute: perform)
}
