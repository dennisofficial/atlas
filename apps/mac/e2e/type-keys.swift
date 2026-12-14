import AppKit
import CoreGraphics
import Darwin
import Foundation

let characters: [Character: (key: CGKeyCode, shift: Bool)] = [
    "a": (0, false), "b": (11, false), "c": (8, false), "d": (2, false),
    "e": (14, false), "f": (3, false), "g": (5, false), "h": (4, false),
    "i": (34, false), "j": (38, false), "k": (40, false), "l": (37, false),
    "m": (46, false), "n": (45, false), "o": (31, false), "p": (35, false),
    "q": (12, false), "r": (15, false), "s": (1, false), "t": (17, false),
    "u": (32, false), "v": (9, false), "w": (13, false), "x": (7, false),
    "y": (16, false), "z": (6, false),
    "0": (29, false), "1": (18, false), "2": (19, false), "3": (20, false),
    "4": (21, false), "5": (23, false), "6": (22, false), "7": (26, false),
    "8": (28, false), "9": (25, false),
    ":": (41, true), "/": (44, false), ".": (47, false), "-": (27, false),
    " ": (49, false),
]

let namedKeys: [String: CGKeyCode] = [
    "ArrowDown": 125,
    "Return": 36,
    "Escape": 53,
]

let chordKeys: [String: CGKeyCode] = [
    "a": 0, "b": 11, "c": 8, "d": 2, "e": 14, "f": 3, "g": 5,
    "h": 4, "i": 34, "j": 38, "k": 40, "l": 37, "m": 46,
    "n": 45, "o": 31, "p": 35, "q": 12, "r": 15, "s": 1,
    "t": 17, "u": 32, "v": 9, "w": 13, "x": 7, "y": 16,
    "z": 6,
    "[": 33, "]": 30, "=": 24, "-": 27,
    "0": 29, "1": 18, "2": 19, "3": 20, "4": 21,
    "5": 23, "6": 22, "7": 26, "8": 28, "9": 25,
    "plus": 24, "minus": 27,
    "Tab": 48, "Return": 36, "Escape": 53,
    "ArrowDown": 125, "ArrowUp": 126, "ArrowLeft": 123, "ArrowRight": 124,
]

let modifierKeys: [(code: CGKeyCode, flag: CGEventFlags)] = [
    (code: 55, flag: .maskCommand),
    (code: 56, flag: .maskShift),
    (code: 58, flag: .maskAlternate),
    (code: 59, flag: .maskControl),
]

let trackedFlags: CGEventFlags = [.maskCommand, .maskControl, .maskAlternate, .maskShift]

func postModifier(code: CGKeyCode, down: Bool, flags: CGEventFlags) {
    guard let event = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: down) else {
        exit(70)
    }
    event.type = .flagsChanged
    event.flags = flags
    event.post(tap: .cghidEventTap)
}

func resetModifiers() {
    for modifier in modifierKeys.reversed() {
        postModifier(code: modifier.code, down: false, flags: [])
    }
}

func pressModifiers(_ flags: CGEventFlags) -> [(code: CGKeyCode, flag: CGEventFlags)] {
    var pressed: [(code: CGKeyCode, flag: CGEventFlags)] = []
    var accumulated: CGEventFlags = []
    for modifier in modifierKeys where flags.contains(modifier.flag) {
        accumulated.insert(modifier.flag)
        postModifier(code: modifier.code, down: true, flags: accumulated)
        pressed.append(modifier)
        Thread.sleep(forTimeInterval: 0.02)
    }
    return pressed
}

func releaseModifiers(_ pressed: [(code: CGKeyCode, flag: CGEventFlags)]) {
    var remaining = pressed.reduce(into: CGEventFlags()) { $0.insert($1.flag) }
    for modifier in pressed.reversed() {
        remaining.remove(modifier.flag)
        postModifier(code: modifier.code, down: false, flags: remaining)
        Thread.sleep(forTimeInterval: 0.02)
    }
}

func heldModifiers() -> CGEventFlags {
    CGEventSource.flagsState(.combinedSessionState).intersection(trackedFlags)
}

func verifyModifiersReleased() {
    let started = Date()
    let deadline = started.addingTimeInterval(2)
    var nextRelease = started.addingTimeInterval(0.5)
    var reposts = 0
    while Date() < deadline {
        if heldModifiers().isEmpty {
            let waited = Int(Date().timeIntervalSince(started) * 1000)
            fputs("modifier flags cleared after \(waited)ms with \(reposts) re-posted releases\n", stderr)
            return
        }
        if Date() >= nextRelease {
            resetModifiers()
            reposts += 1
            nextRelease = Date().addingTimeInterval(0.25)
        }
        Thread.sleep(forTimeInterval: 0.005)
    }
    let stuck = heldModifiers()
    if !stuck.isEmpty {
        fputs("physical modifier flags still pressed 2s after release (\(reposts) re-posted releases): \(stuck.rawValue)\n", stderr)
        exit(69)
    }
}

func printFrontmost() {
    print(NSWorkspace.shared.frontmostApplication?.processIdentifier ?? -1)
}

func post(code: CGKeyCode, flags: CGEventFlags) {
    let pressed = pressModifiers(flags)
    guard let down = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: true),
          let up = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: false) else {
        releaseModifiers(pressed)
        exit(70)
    }
    down.flags = flags
    up.flags = flags
    down.post(tap: .cghidEventTap)
    Thread.sleep(forTimeInterval: 0.06)
    up.post(tap: .cghidEventTap)
    Thread.sleep(forTimeInterval: 0.06)
    releaseModifiers(pressed)
}

func flagOf(_ name: String) -> CGEventFlags? {
    switch name.lowercased() {
    case "command", "cmd", "meta": return .maskCommand
    case "control", "ctrl": return .maskControl
    case "shift": return .maskShift
    case "alt", "option": return .maskAlternate
    default: return nil
    }
}

func postChord(_ value: String) {
    let parts = value.split(separator: "+").map(String.init)
    guard parts.count >= 1, let last = parts.last else {
        fputs("Unsupported physical chord: \(value)\n", stderr)
        exit(64)
    }
    var flags: CGEventFlags = []
    for modifier in parts.dropLast() {
        guard let flag = flagOf(modifier) else {
            fputs("Unsupported physical chord modifier: \(modifier)\n", stderr)
            exit(64)
        }
        flags.insert(flag)
    }
    let name = last == "Plus" ? "plus" : last == "Minus" ? "minus" : last
    let lookup = name.count == 1 ? name.lowercased() : name
    guard let code = chordKeys[lookup] else {
        fputs("Unsupported physical chord key: \(last)\n", stderr)
        exit(64)
    }
    if lookup == "plus" {
        flags.insert(.maskShift)
    }
    post(code: code, flags: flags)
}

func postMouseButton(_ name: String, _ x: String, _ y: String) {
    let number: Int64
    switch name.lowercased() {
    case "back": number = 3
    case "forward": number = 4
    default:
        fputs("Unsupported physical mouse button: \(name)\n", stderr)
        exit(64)
    }
    guard let pointX = Double(x), let pointY = Double(y) else {
        fputs("Unsupported physical mouse position: \(x),\(y)\n", stderr)
        exit(64)
    }
    let point = CGPoint(x: pointX, y: pointY)
    guard let down = CGEvent(mouseEventSource: nil, mouseType: .otherMouseDown, mouseCursorPosition: point, mouseButton: .center),
          let up = CGEvent(mouseEventSource: nil, mouseType: .otherMouseUp, mouseCursorPosition: point, mouseButton: .center) else {
        exit(70)
    }
    down.setIntegerValueField(.mouseEventButtonNumber, value: number)
    up.setIntegerValueField(.mouseEventButtonNumber, value: number)
    down.flags = []
    up.flags = []
    down.post(tap: .cghidEventTap)
    Thread.sleep(forTimeInterval: 0.06)
    up.post(tap: .cghidEventTap)
    Thread.sleep(forTimeInterval: 0.06)
}

func perform(_ arguments: [String]) {
    if arguments.count == 4 && arguments[0] == "--mouse-button" {
        postMouseButton(arguments[1], arguments[2], arguments[3])
        return
    }
    if arguments.count == 1 {
        for character in arguments[0] {
            guard let mapped = characters[character] else {
                fputs("Unsupported physical test key: \(character)\n", stderr)
                exit(64)
            }
            post(code: mapped.key, flags: mapped.shift ? .maskShift : [])
        }
        return
    }
    if arguments.count == 2 && arguments[0] == "--chord" {
        postChord(arguments[1])
        return
    }
    guard arguments.count == 2 else {
        fputs("usage: type-keys <text> | type-keys --key ArrowDown | type-keys --chord Command+W | type-keys --mouse-button back 10 20\n", stderr)
        exit(64)
    }
    guard arguments[0] == "--key" else {
        fputs("Unsupported physical test argument: \(arguments[0])\n", stderr)
        exit(64)
    }
    guard let code = namedKeys[arguments[1]] else {
        fputs("Unsupported physical test key: \(arguments[1])\n", stderr)
        exit(64)
    }
    post(code: code, flags: [])
}

let arguments = Array(CommandLine.arguments.dropFirst())
if arguments == ["--frontmost"] {
    printFrontmost()
    exit(0)
}
resetModifiers()
perform(arguments)
verifyModifiersReleased()
