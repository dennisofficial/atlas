import UIKit

struct BarOcclusion: Equatable {
  let leading: Double
  let trailing: Double

  static let none = BarOcclusion(leading: 0, trailing: 0)

  static func read(in view: UIView) -> BarOcclusion {
    #if canImport(UIKit, _version: 9127.0.85)
    if #available(iOS 27.1, *) {
      let frames = view.reservedRegions(kind: .occlusion).map { $0.frame }
      return of(frames: frames, in: view)
    }
    #endif
    return .none
  }

  private static func of(frames: [CGRect], in view: UIView) -> BarOcclusion {
    let bounds = view.bounds
    var left: CGFloat = 0
    var right: CGFloat = 0
    for frame in frames where frame.minY < bounds.maxY && frame.maxY > bounds.minY {
      if frame.midX >= bounds.midX {
        right = max(right, bounds.maxX - frame.minX)
      } else {
        left = max(left, frame.maxX - bounds.minX)
      }
    }
    let isRightToLeft = view.effectiveUserInterfaceLayoutDirection == .rightToLeft
    return BarOcclusion(
      leading: Double(isRightToLeft ? right : left),
      trailing: Double(isRightToLeft ? left : right)
    )
  }
}
