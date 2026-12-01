import UIKit

enum TabBarReader {
  private static let maxNodes = 4000

  static func report(from probe: UIView, window: UIWindow) -> [String: Any]? {
    guard let tabBar = tabBar(from: probe) ?? tabBar(in: window) else {
      return nil
    }
    let attached = tabBar.window != nil
    return [
      "frame": GeometryPayload.rect(attached ? tabBar.convert(tabBar.bounds, to: nil) : tabBar.frame),
      "isHidden": tabBar.isHidden,
      "attachedToWindow": attached,
    ]
  }

  private static func tabBar(from probe: UIView) -> UITabBar? {
    var responder: UIResponder? = probe
    while let current = responder {
      if let controller = current as? UIViewController {
        return controller.tabBarController?.tabBar
      }
      responder = current.next
    }
    return nil
  }

  private static func tabBar(in window: UIWindow) -> UITabBar? {
    var queue: [UIView] = [window]
    var visited = 0
    while !queue.isEmpty && visited < maxNodes {
      let view = queue.removeFirst()
      visited += 1
      if let tabBar = view as? UITabBar {
        return tabBar
      }
      queue.append(contentsOf: view.subviews)
    }
    return nil
  }
}
