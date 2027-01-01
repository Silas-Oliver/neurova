// Neurova Helper. Firefox, Zen and the other browsers built on Firefox have no Bluetooth of
// their own, so this finds the glove for them and passes its lines to the website, and the
// website's commands back. It sits in the menu bar and does nothing until the site asks.
//
//   glove  <-- Bluetooth -->  this app  <-- 127.0.0.1 only -->  neurovatech.me in the browser
//
// Nothing is kept, nothing leaves the computer, and only our own site is answered.
//
// Messages to the site are JSON: {"state": "..."} or {"data": "text from the glove"}.
// States: searching, connected, lost, none, several, off, denied, failed. Anything the site
// sends is a command for the glove, as plain text.
//
//   --local      also answers the site while it is being worked on, at http://localhost
//   --pretend    a made-up glove, for testing without one

import AppKit
import CoreBluetooth
import Network

let PORT: NWEndpoint.Port = 47811
let NAME = "neurova-glove"
let local = CommandLine.arguments.contains("--local")
let pretending = CommandLine.arguments.contains("--pretend")
let OURS = ["https://neurovatech.me", "https://www.neurovatech.me"]

func isOurs(_ origin: String?) -> Bool {
    guard let origin = origin?.lowercased() else { return false }
    return OURS.contains(origin) || (local && (origin == "http://localhost" || origin.hasPrefix("http://localhost:")))
}

protocol Glove: AnyObject {
    var tell: (([String: String]) -> Void)? { get set }
    func find()
    func send(_ data: Data)
    func letGo()
}

// ---------------- the glove over Bluetooth ----------------
final class RealGlove: NSObject, Glove, CBCentralManagerDelegate, CBPeripheralDelegate {
    private let service = CBUUID(string: "6E400001-B5A3-F393-E0A9-E50E24DCCA9E")
    private let toGlove = CBUUID(string: "6E400002-B5A3-F393-E0A9-E50E24DCCA9E")
    private let fromGlove = CBUUID(string: "6E400003-B5A3-F393-E0A9-E50E24DCCA9E")
    private var central: CBCentralManager?
    private var found: [UUID: CBPeripheral] = [:]
    private var glove: CBPeripheral?
    private var writing: CBCharacteristic?
    private var ready = false, wanted = false, search = 0
    private var partial = Data()
    private var waiting: [Data] = []
    var tell: (([String: String]) -> Void)?

    func find() {
        wanted = true
        // Made on the first request, so macOS asks about Bluetooth when it is needed.
        if let central = central { centralManagerDidUpdateState(central) }
        else { central = CBCentralManager(delegate: self, queue: .main) }
    }

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        switch central.state {
        case .poweredOn: if wanted && glove == nil { scan(central) }
        case .poweredOff, .unsupported: stop("off")
        case .unauthorized: stop("denied")
        default: break    // still starting up, or macOS is asking the person
        }
    }

    private func scan(_ central: CBCentralManager) {
        search += 1
        let mine = search
        found = [:]
        tell?(["state": "searching"])
        central.scanForPeripherals(withServices: [service])
        after(12) { if self.search == mine && self.glove == nil && self.found.isEmpty { self.stop("none") } }
    }

    func centralManager(_ central: CBCentralManager, didDiscover p: CBPeripheral, advertisementData: [String: Any], rssi: NSNumber) {
        guard wanted, glove == nil else { return }
        found[p.identifier] = p
        guard found.count == 1 else { return }
        // A moment for any second glove to show up: picking one of two could be the wrong hand.
        let mine = search
        after(1.5) {
            guard self.search == mine, self.wanted, self.glove == nil else { return }
            central.stopScan()
            guard self.found.count == 1 else { self.stop("several"); return }
            self.glove = p
            p.delegate = self
            central.connect(p)
            self.after(10) { if self.search == mine && self.glove === p && !self.ready { self.stop("failed") } }
        }
    }

    func centralManager(_ central: CBCentralManager, didConnect p: CBPeripheral) { p.discoverServices([service]) }
    func centralManager(_ central: CBCentralManager, didFailToConnect p: CBPeripheral, error: Error?) { if p === glove { stop("failed") } }
    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral p: CBPeripheral, error: Error?) {
        if p === glove { stop(ready ? "lost" : "failed") }
    }

    func peripheral(_ p: CBPeripheral, didDiscoverServices error: Error?) {
        guard p === glove else { return }
        guard let s = p.services?.first(where: { $0.uuid == service }) else { stop("failed"); return }
        p.discoverCharacteristics([toGlove, fromGlove], for: s)
    }
    func peripheral(_ p: CBPeripheral, didDiscoverCharacteristicsFor s: CBService, error: Error?) {
        guard p === glove else { return }
        writing = s.characteristics?.first { $0.uuid == toGlove }
        guard writing != nil, let reading = s.characteristics?.first(where: { $0.uuid == fromGlove }) else { stop("failed"); return }
        p.setNotifyValue(true, for: reading)
    }
    func peripheral(_ p: CBPeripheral, didUpdateNotificationStateFor c: CBCharacteristic, error: Error?) {
        guard p === glove, !ready else { return }
        guard error == nil, c.isNotifying else { stop("failed"); return }
        ready = true
        tell?(["state": "connected"])
    }
    func peripheral(_ p: CBPeripheral, didUpdateValueFor c: CBCharacteristic, error: Error?) {
        guard p === glove, ready, let value = c.value else { return }
        // Whole lines only, so no character is ever cut in half between two messages.
        partial.append(value)
        guard let end = partial.lastIndex(of: 10) else {
            if partial.count > 4096 { partial = Data() }
            return
        }
        let whole = partial[...end]
        partial = Data(partial[partial.index(after: end)...])
        tell?(["data": String(decoding: whole, as: UTF8.self)])
    }

    // 20 bytes fit every connection. macOS says when it has room for more.
    func send(_ data: Data) {
        guard ready else { return }
        for i in stride(from: 0, to: data.count, by: 20) { waiting.append(data.subdata(in: i..<min(i + 20, data.count))) }
        flush()
    }
    func peripheralIsReady(toSendWriteWithoutResponse p: CBPeripheral) { flush() }
    private func flush() {
        guard let p = glove, let c = writing else { return }
        let quick = c.properties.contains(.writeWithoutResponse)
        while !waiting.isEmpty, !quick || p.canSendWriteWithoutResponse {
            p.writeValue(waiting.removeFirst(), for: c, type: quick ? .withoutResponse : .withResponse)
        }
    }

    private func after(_ seconds: Double, _ work: @escaping () -> Void) { DispatchQueue.main.asyncAfter(deadline: .now() + seconds, execute: work) }
    private func stop(_ state: String) {
        guard wanted else { return }
        letGo()
        tell?(["state": state])
    }
    func letGo() {
        wanted = false; ready = false; search += 1
        partial = Data(); waiting = []; writing = nil; found = [:]
        let old = glove
        glove = nil
        if central?.state == .poweredOn { central?.stopScan(); if let old = old { central?.cancelPeripheralConnection(old) } }
    }
}

// ---------------- a made-up glove ----------------
final class PretendGlove: Glove {
    var tell: (([String: String]) -> Void)?
    private var timer: Timer?
    private var count = 0
    func find() {
        tell?(["state": "searching"])
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self.tell?(["state": "connected"]) }
    }
    func send(_ data: Data) {
        for line in String(decoding: data, as: UTF8.self).split(separator: "\n") {
            switch line {
            case "STATUS": tell?(["data": "STATUS:uncalibrated\n"])
            case "VERSION": tell?(["data": "FIRMWARE:pretend\n"])
            case "EMG_STREAM_START":
                tell?(["data": "EMG_STREAM:started\n"])
                timer?.invalidate()
                timer = Timer.scheduledTimer(withTimeInterval: 0.025, repeats: true) { _ in
                    self.count += 1
                    self.tell?(["data": "EMG_LIVE:\(300 + Int(200 * sin(Double(self.count) / 20))),12\n"])
                }
            case "EMG_STREAM_STOP": timer?.invalidate(); tell?(["data": "EMG_STREAM:stopped\n"])
            default: break
            }
        }
    }
    func letGo() { timer?.invalidate() }
}

// ---------------- the website ----------------
final class Door {
    private let glove: Glove
    private var listener: NWListener?
    private var site: NWConnection?
    var changed: ((String) -> Void)?

    init(_ glove: Glove) {
        self.glove = glove
        glove.tell = { [weak self] message in
            guard let self = self, let site = self.site else { return }
            self.write(message, to: site)
            guard let state = message["state"] else { return }
            self.changed?(state)
            if state != "searching" && state != "connected" { self.close(site) }
        }
    }

    func open() {
        let socket = NWProtocolWebSocket.Options()
        socket.autoReplyPing = true
        socket.maximumMessageSize = 4096
        socket.setClientRequestHandler(.main) { names, headers in
            let origin = headers.first { $0.name.lowercased() == "origin" }?.value
            let ok = names.contains(NAME) && isOurs(origin)
            return NWProtocolWebSocket.Response(status: ok ? .accept : .reject, subprotocol: ok ? NAME : nil)
        }
        let way = NWParameters.tcp
        way.allowLocalEndpointReuse = true
        way.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: PORT)   // this computer only
        way.defaultProtocolStack.applicationProtocols.insert(socket, at: 0)
        guard let listener = try? NWListener(using: way) else { changed?("busy"); return }
        self.listener = listener
        listener.stateUpdateHandler = { [weak self] in if case .failed = $0 { self?.changed?("busy") } }
        listener.newConnectionHandler = { [weak self] in self?.welcome($0) }
        listener.start(queue: .main)
    }

    private func welcome(_ next: NWConnection) {
        next.stateUpdateHandler = { [weak self, weak next] state in
            guard let self = self, let next = next else { return }
            switch state {
            case .ready:      // only after the check above has let it in
                if let old = self.site { self.close(old) }   // the newest tab has the glove
                self.site = next
                self.glove.find()
                self.read(next)
            case .failed, .cancelled: self.left(next)
            default: break
            }
        }
        next.start(queue: .main)
    }

    private func read(_ from: NWConnection) {
        from.receiveMessage { [weak self] data, context, _, error in
            guard let self = self, self.site === from else { return }
            let kind = (context?.protocolMetadata(definition: NWProtocolWebSocket.definition) as? NWProtocolWebSocket.Metadata)?.opcode
            if error != nil || kind == .close || kind == nil { self.close(from); return }
            if kind == .text, let data = data { self.glove.send(data) }
            self.read(from)
        }
    }

    private func write(_ message: [String: String], to: NWConnection) {
        guard let data = try? JSONSerialization.data(withJSONObject: message) else { return }
        let text = NWConnection.ContentContext(identifier: "text", metadata: [NWProtocolWebSocket.Metadata(opcode: .text)])
        to.send(content: data, contentContext: text, isComplete: true, completion: .contentProcessed { _ in })
    }

    private func close(_ one: NWConnection) {
        left(one)
        let bye = NWProtocolWebSocket.Metadata(opcode: .close)
        bye.closeCode = .protocolCode(.normalClosure)
        one.send(content: nil, contentContext: .init(identifier: "close", metadata: [bye]), isComplete: true,
                 completion: .contentProcessed { _ in one.cancel() })
    }

    private func left(_ one: NWConnection) {
        guard site === one else { return }
        site = nil
        glove.letGo()
        changed?("idle")
    }
}

// ---------------- the menu bar ----------------
final class App: NSObject, NSApplicationDelegate {
    private let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    private let line = NSMenuItem(title: "No glove connected", action: nil, keyEquivalent: "")
    private let door = Door(pretending ? PretendGlove() : RealGlove())

    func applicationDidFinishLaunching(_: Notification) {
        item.button?.image = NSImage(systemSymbolName: "hand.raised", accessibilityDescription: "Neurova")
        let menu = NSMenu()
        menu.addItem(line)
        menu.addItem(.separator())
        let open = NSMenuItem(title: "Open Neurova", action: #selector(openSite), keyEquivalent: "o")
        open.target = self
        menu.addItem(open)
        menu.addItem(NSMenuItem(title: "Quit Neurova Helper", action: #selector(NSApplication.terminate), keyEquivalent: "q"))
        item.menu = menu
        door.changed = { [weak self] state in
            self?.line.title = ["connected": "Glove connected", "searching": "Looking for your glove",
                                "busy": "Neurova Helper is already open"][state] ?? "No glove connected"
            self?.item.button?.image = NSImage(systemSymbolName: state == "connected" ? "hand.raised.fill" : "hand.raised",
                                               accessibilityDescription: "Neurova")
        }
        door.open()
    }

    // ?helper tells the site, once, that this browser has a helper to ask.
    @objc private func openSite() { NSWorkspace.shared.open(URL(string: "https://neurovatech.me/?helper")!) }
}

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(.accessory)
app.run()
