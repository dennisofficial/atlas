import UIKit

enum GeometryPayload {
  static func rect(_ rect: CGRect) -> [String: Any] {
    return [
      "x": number(rect.origin.x),
      "y": number(rect.origin.y),
      "width": number(rect.size.width),
      "height": number(rect.size.height),
    ]
  }

  static func insets(_ insets: UIEdgeInsets) -> [String: Any] {
    return [
      "top": number(insets.top),
      "left": number(insets.left),
      "bottom": number(insets.bottom),
      "right": number(insets.right),
    ]
  }

  static func directionalInsets(_ insets: NSDirectionalEdgeInsets) -> [String: Any] {
    return [
      "top": number(insets.top),
      "leading": number(insets.leading),
      "bottom": number(insets.bottom),
      "trailing": number(insets.trailing),
    ]
  }

  static func orientation(_ orientation: UIInterfaceOrientation) -> String {
    switch orientation {
    case .portrait: return "portrait"
    case .portraitUpsideDown: return "portraitUpsideDown"
    case .landscapeLeft: return "landscapeLeft"
    case .landscapeRight: return "landscapeRight"
    default: return "unknown"
    }
  }

  static func sizeClass(_ sizeClass: UIUserInterfaceSizeClass) -> String {
    switch sizeClass {
    case .compact: return "compact"
    case .regular: return "regular"
    default: return "unspecified"
    }
  }

  private static func number(_ value: CGFloat) -> Double {
    return (Double(value) * 1000).rounded() / 1000
  }
}
