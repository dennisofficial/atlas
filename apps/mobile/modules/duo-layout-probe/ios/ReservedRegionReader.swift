import UIKit

enum ReservedRegionReader {
  static let selectorName = "reservedRegionsOfKind:options:"
  static let className = "UIViewReservedRegion"

  // The SDK guard expo-hinge ships for its iOS 27.1 UIHingeInteraction code, which this app already builds.
  // https://github.com/expo/expo/blob/main/packages/expo-hinge/ios/HingeObserver.swift
  static var compiledIn: Bool {
    #if canImport(UIKit, _version: 9127.0.85)
    return true
    #else
    return false
    #endif
  }

  static var availableAtRuntime: Bool {
    #if canImport(UIKit, _version: 9127.0.85)
    if #available(iOS 27.1, *) {
      return true
    }
    #endif
    return false
  }

  static var classPresent: Bool {
    return NSClassFromString(className) != nil
  }

  static func viewResponds(_ view: UIView) -> Bool {
    return view.responds(to: NSSelectorFromString(selectorName))
  }

  static func regions(of view: UIView, toWindow: (CGRect) -> CGRect) -> [[String: Any]] {
    #if canImport(UIKit, _version: 9127.0.85)
    if #available(iOS 27.1, *) {
      return read(view: view, toWindow: toWindow)
    }
    #endif
    return []
  }

  #if canImport(UIKit, _version: 9127.0.85)
  // https://developer.apple.com/documentation/uikit/uiview/reservedregions(kind:options:)
  @available(iOS 27.1, *)
  private static func read(view: UIView, toWindow: (CGRect) -> CGRect) -> [[String: Any]] {
    let kinds: [(name: String, kind: UIView.ReservedRegion.Kind)] = [
      ("occlusion", .occlusion),
      ("division", .division),
    ]
    var payloads: [[String: Any]] = []
    for entry in kinds {
      let regions = view.reservedRegions(kind: entry.kind, options: .includeInactive)
      for region in regions {
        payloads.append([
          "kind": entry.name,
          "isActive": region.isActive,
          "id": "\(region.id)",
          "frame": GeometryPayload.rect(toWindow(region.frame)),
          "localFrame": GeometryPayload.rect(region.frame),
          "margins": GeometryPayload.insets(region.margins),
        ])
      }
    }
    return payloads
  }
  #endif
}
