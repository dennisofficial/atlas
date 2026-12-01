import UIKit

enum NavigationBarReader {
  private static let maxSubviews = 60
  private static let maxDepth = 3

  static func report(from probe: UIView) -> [String: Any]? {
    guard let bar = navigationBar(from: probe) else {
      return nil
    }
    return [
      "frame": GeometryPayload.rect(bar.convert(bar.bounds, to: nil)),
      "bounds": GeometryPayload.rect(bar.bounds),
      "layoutMargins": GeometryPayload.insets(bar.layoutMargins),
      "directionalLayoutMargins": GeometryPayload.directionalInsets(bar.directionalLayoutMargins),
      "safeAreaInsets": GeometryPayload.insets(bar.safeAreaInsets),
      "isHidden": bar.isHidden,
      "isTranslucent": bar.isTranslucent,
      "privateViewDerivedItems": BarItemReader.items(in: bar),
      "privateViewDerivedSubviews": subviews(of: bar),
    ]
  }

  private static func navigationBar(from probe: UIView) -> UINavigationBar? {
    var responder: UIResponder? = probe
    while let current = responder {
      if let controller = current as? UIViewController {
        return (controller as? UINavigationController)?.navigationBar
          ?? controller.navigationController?.navigationBar
      }
      responder = current.next
    }
    return nil
  }

  private static func subviews(of bar: UINavigationBar) -> [[String: Any]] {
    var found: [[String: Any]] = []
    collect(from: bar, depth: 1, into: &found)
    return found
  }

  private static func collect(from view: UIView, depth: Int, into found: inout [[String: Any]]) {
    for child in view.subviews {
      if found.count >= maxSubviews {
        return
      }
      if child.bounds.isEmpty || child.isHidden {
        continue
      }
      found.append([
        "depth": depth,
        "type": String(describing: type(of: child)),
        "frame": GeometryPayload.rect(child.convert(child.bounds, to: nil)),
        "accessibilityLabel": child.accessibilityLabel ?? "",
      ])
      if depth < maxDepth {
        collect(from: child, depth: depth + 1, into: &found)
      }
    }
  }
}
