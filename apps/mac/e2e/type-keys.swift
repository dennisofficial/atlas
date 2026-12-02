import CoreGraphics
import Darwin
import Foundation

let keys: [Character: CGKeyCode] = [
    "a": 0, "b": 11, "c": 8, "d": 2, "e": 14, "f": 3, "g": 5,
    "h": 4, "i": 34, "j": 38, "k": 40, "l": 37, "m": 46,
    "n": 45, "o": 31, "p": 35, "q": 12, "r": 15, "s": 1,
    "t": 17, "u": 32, "v": 9, "w": 13, "x": 7, "y": 16,
    "z": 6, " ": 49,
]

let namedKeys: [String: CGKeyCode] = [
    "ArrowDown": 125,
]

func post(code: CGKeyCode) {
    guard let down = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: true),
          let up = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: false) else {
        exit(70)
    }
    down.flags = []
    up.flags = []
    down.post(tap: .cghidEventTap)
    Thread.sleep(forTimeInterval: 0.06)
    up.post(tap: .cghidEventTap)
    Thread.sleep(forTimeInterval: 0.06)
}

let arguments = Array(CommandLine.arguments.dropFirst())

if arguments.count == 1 {
    for character in arguments[0] {
        guard let code = keys[character] else {
            fputs("Unsupported physical test key: \(character)\n", stderr)
            exit(64)
        }
        post(code: code)
    }
    exit(0)
}

guard arguments.count == 2 else {
    fputs("usage: type-keys <text> | type-keys --key ArrowDown\n", stderr)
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

post(code: code)
