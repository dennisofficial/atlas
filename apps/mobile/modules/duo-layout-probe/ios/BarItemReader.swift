import UIKit

// Bar item views are private UIKit views. They are found by the accessibility label that the lab
// screen gives its header items, and by "back" for the back button.
enum BarItemReader {
  static let labelPrefix = "Lab item"
  private static let backFragment = "back"
  private static let maxNodes = 2000

  static func items(in bar: UIView) -> [[String: Any]] {
    var items: [[String: Any]] = []
    var seen = Set<String>()
    var queue: [UIView] = [bar]
    var visited = 0
    while !queue.isEmpty && visited < maxNodes {
      let view = queue.removeFirst()
      visited += 1
      queue.append(contentsOf: view.subviews)
      guard let label = matchingLabel(of: view), view.window != nil, !view.bounds.isEmpty else {
        continue
      }
      let frame = GeometryPayload.rect(view.convert(view.bounds, to: nil))
      let key = "\(label)\(frame)"
      if seen.insert(key).inserted {
        items.append([
          "label": label,
          "type": String(describing: type(of: view)),
          "frame": frame,
        ])
      }
    }
    return items
  }

  private static func matchingLabel(of view: UIView) -> String? {
    guard let label = view.accessibilityLabel, !label.isEmpty else {
      return nil
    }
    if label.hasPrefix(labelPrefix) || label.lowercased().contains(backFragment) {
      return label
    }
    return nil
  }
}
