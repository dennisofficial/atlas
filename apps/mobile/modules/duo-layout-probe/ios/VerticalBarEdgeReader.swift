import UIKit

enum VerticalBarEdgeReader {
  // The same SDK guard and trait that expo-status-bar reads on iOS 27.1.
  // https://github.com/expo/expo/blob/main/packages/expo-status-bar/ios/StatusBarModule.swift
  static func edge(of traits: UITraitCollection) -> String {
    #if canImport(UIKit, _version: 9127.0.85)
    if #available(iOS 27.1, tvOS 27.1, *) {
      switch traits.verticalBarEdge {
      case .leading: return "leading"
      case .trailing: return "trailing"
      default: return "none"
      }
    }
    #endif
    return "unavailable"
  }
}
