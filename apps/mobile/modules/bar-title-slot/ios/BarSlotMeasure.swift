import UIKit

struct BarSlot: Equatable {
  let barWidth: CGFloat
  let minX: CGFloat
  let maxX: CGFloat

  var payload: [String: Any] {
    return ["barWidth": barWidth, "minX": minX, "maxX": maxX]
  }
}

enum BarSlotMeasure {
  static func slot(of bar: UINavigationBar, regionsView: UIView) -> BarSlot {
    let bounds = bar.bounds
    var minX = max(bar.layoutMargins.left, bar.safeAreaInsets.left)
    var maxX = bounds.width - max(bar.layoutMargins.right, bar.safeAreaInsets.right)
    let overlapping = occlusionFrames(of: bar, regionsView: regionsView).filter {
      $0.minY < bounds.maxY && $0.maxY > bounds.minY
    }
    for frame in overlapping {
      if frame.midX >= bounds.midX {
        maxX = min(maxX, frame.minX)
      } else {
        minX = max(minX, frame.maxX)
      }
    }
    return BarSlot(barWidth: bounds.width.rounded(), minX: minX.rounded(.up), maxX: maxX.rounded(.down))
  }

  private static func occlusionFrames(of bar: UINavigationBar, regionsView: UIView) -> [CGRect] {
    var frames: [CGRect] = []
    if let statusBar = cornerStatusBarFrame(in: bar) {
      frames.append(statusBar)
    }
    #if canImport(UIKit, _version: 9127.0.85) // iOS 27.1 SDK
    if #available(iOS 27.1, *) {
      let regions = regionsView.reservedRegions(kind: .occlusion)
      frames.append(contentsOf: regions.map { regionsView.convert($0.frame, to: bar) })
    }
    #endif
    return frames
  }

  // A status bar narrower than half the bar is a corner cluster, as on the open iPhone Duo in portrait.
  private static func cornerStatusBarFrame(in bar: UINavigationBar) -> CGRect? {
    guard
      let window = bar.window,
      let manager = window.windowScene?.statusBarManager,
      !manager.isStatusBarHidden
    else {
      return nil
    }
    let frame = bar.convert(manager.statusBarFrame, from: window)
    guard !frame.isEmpty, frame.width < bar.bounds.width / 2 else {
      return nil
    }
    return frame
  }
}
