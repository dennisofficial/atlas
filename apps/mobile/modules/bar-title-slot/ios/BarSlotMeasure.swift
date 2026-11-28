import UIKit

struct BarSlot: Equatable {
  let barWidth: CGFloat
  let minX: CGFloat
  let maxX: CGFloat
  let sources: String

  var payload: [String: Any] {
    return ["barWidth": barWidth, "minX": minX, "maxX": maxX]
  }
}

enum BarSlotMeasure {
  static func slot(of bar: UINavigationBar, regionsView: UIView) -> BarSlot {
    let bounds = bar.bounds
    var minX: CGFloat = 0
    var maxX = bounds.width
    let statusBar = cornerStatusBarFrame(in: bar)
    let regions = occlusionFrames(of: bar, regionsView: regionsView)
    let overlapping = ([statusBar].compactMap { $0 } + regions).filter {
      $0.minY < bounds.maxY && $0.maxY > bounds.minY
    }
    for frame in overlapping {
      if frame.midX >= bounds.midX {
        maxX = min(maxX, frame.minX)
      } else {
        minX = max(minX, frame.maxX)
      }
    }
    let sources = [
      "bar=\(describe(bar.convert(bounds, to: nil)))",
      "margins=\(Int(bar.layoutMargins.left)),\(Int(bar.layoutMargins.right))",
      "safe=\(Int(bar.safeAreaInsets.left)),\(Int(bar.safeAreaInsets.right))",
      "status=\(statusBar.map(describe) ?? "none")",
      "regions=\(regions.map(describe).joined(separator: "|"))",
    ].joined(separator: " ")
    return BarSlot(
      barWidth: bounds.width.rounded(),
      minX: max(0, minX).rounded(.up),
      maxX: min(bounds.width, maxX).rounded(.down),
      sources: sources
    )
  }

  private static func describe(_ rect: CGRect) -> String {
    return "\(Int(rect.minX)):\(Int(rect.minY)):\(Int(rect.width))x\(Int(rect.height))"
  }

  private static func occlusionFrames(of bar: UINavigationBar, regionsView: UIView) -> [CGRect] {
    #if canImport(UIKit, _version: 9127.0.85) // iOS 27.1 SDK
    if #available(iOS 27.1, *) {
      return regionsView.reservedRegions(kind: .occlusion).map {
        regionsView.convert($0.frame, to: bar)
      }
    }
    #endif
    return []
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
