import UIKit

final class BarLayoutTracker: UIView {
  var onLayout: (() -> Void)?
  private(set) var occlusion = BarOcclusion.none

  // UIKit re-runs updateConstraints when a reserved region read there changes.
  // https://developer.apple.com/documentation/uikit/uiview/reservedregion
  override class var requiresConstraintBasedLayout: Bool {
    return true
  }

  override func updateConstraints() {
    occlusion = BarOcclusion.read(in: self)
    onLayout?()
    super.updateConstraints()
  }

  override init(frame: CGRect) {
    super.init(frame: frame)
    isUserInteractionEnabled = false
    backgroundColor = .clear
    preservesSuperviewLayoutMargins = true
  }

  required init?(coder: NSCoder) {
    return nil
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    occlusion = BarOcclusion.read(in: self)
    onLayout?()
  }

  override func safeAreaInsetsDidChange() {
    super.safeAreaInsetsDidChange()
    onLayout?()
  }

  override func layoutMarginsDidChange() {
    super.layoutMarginsDidChange()
    onLayout?()
  }
}
