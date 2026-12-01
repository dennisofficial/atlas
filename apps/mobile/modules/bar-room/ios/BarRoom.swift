import UIKit

struct BarRoom: Equatable {
  let barWidth: Double
  let leading: Double
  let trailing: Double
  let safeLeading: Double
  let safeTrailing: Double
  let occludedLeading: Double
  let occludedTrailing: Double

  init(bar: UINavigationBar, occlusion: BarOcclusion) {
    let margins = bar.directionalLayoutMargins
    let safeArea = bar.safeAreaInsets
    let isRightToLeft = bar.effectiveUserInterfaceLayoutDirection == .rightToLeft
    barWidth = Double(bar.bounds.width)
    leading = Double(margins.leading)
    trailing = Double(margins.trailing)
    safeLeading = Double(isRightToLeft ? safeArea.right : safeArea.left)
    safeTrailing = Double(isRightToLeft ? safeArea.left : safeArea.right)
    occludedLeading = occlusion.leading
    occludedTrailing = occlusion.trailing
  }

  var payload: [String: Double] {
    return [
      "barWidth": barWidth,
      "leading": leading,
      "trailing": trailing,
      "safeLeading": safeLeading,
      "safeTrailing": safeTrailing,
      "occludedLeading": occludedLeading,
      "occludedTrailing": occludedTrailing,
    ]
  }
}
