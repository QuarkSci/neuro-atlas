// Opens a page in the system WebKit (Safari's engine), runs JS steps, saves snapshots.
// usage: wkshot URL W H steps.json  — steps: [{"js": "...", "wait": 1.0, "png": "/path"}]
import AppKit
import WebKit
let a = CommandLine.arguments
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let W = Double(a[2])!, H = Double(a[3])!
let steps = try! JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: a[4]))) as! [[String: Any]]
let conf = WKWebViewConfiguration()
conf.websiteDataStore = .nonPersistent()
let view = WKWebView(frame: NSRect(x: 0, y: 0, width: W, height: H), configuration: conf)
let win = NSWindow(contentRect: NSRect(x: 0, y: 0, width: W, height: H), styleMask: [.borderless], backing: .buffered, defer: false)
win.contentView = view
win.orderBack(nil)
view.load(URLRequest(url: URL(string: a[1])!))
func run(_ i: Int) {
  if i >= steps.count { exit(0) }
  let s = steps[i]
  view.callAsyncJavaScript(s["js"] as? String ?? "return 0", arguments: [:], in: nil, in: .page) { r in
    switch r { case .success(let v): print("step \(i):", v ?? "nil"); case .failure(let e): print("step \(i) error:", e) }
    fflush(stdout)
    DispatchQueue.main.asyncAfter(deadline: .now() + (s["wait"] as? Double ?? 0.2)) {
      guard let png = s["png"] as? String else { return run(i + 1) }
      view.takeSnapshot(with: nil) { img, err in
        if let img, let t = img.tiffRepresentation, let b = NSBitmapImageRep(data: t), let d = b.representation(using: .png, properties: [:]) { try! d.write(to: URL(fileURLWithPath: png)) } else { print("snapshot failed", err as Any) }
        run(i + 1)
      }
    }
  }
}
DispatchQueue.main.asyncAfter(deadline: .now() + 2) { run(0) }
DispatchQueue.main.asyncAfter(deadline: .now() + 85) { print("timeout"); exit(2) }
app.run()
