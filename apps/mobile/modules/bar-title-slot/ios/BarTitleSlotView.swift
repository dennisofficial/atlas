import ExpoModulesCore
import UIKit

public final class BarTitleSlotView: ExpoView {
  let onSlotChange = EventDispatcher()
  private let tracker = BarLayoutTracker()
  private var lastSlot: BarSlot?

  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
    tracker.onLayout = { [weak self] in
      self?.report()
    }
  }

  deinit {
    tracker.removeFromSuperview()
  }

  public override func didMoveToWindow() {
    super.didMoveToWindow()
    attach()
  }

  public override func layoutSubviews() {
    super.layoutSubviews()
    attach()
  }

  private func attach() {
    guard window != nil, let bar = enclosingNavigationBar() else {
      tracker.removeFromSuperview()
      return
    }
    if tracker.superview !== bar {
      tracker.frame = bar.bounds
      tracker.autoresizingMask = [.flexibleWidth, .flexibleHeight]
      bar.insertSubview(tracker, at: 0)
      DispatchQueue.main.async { [weak self] in
        self?.report()
      }
    }
    report()
  }

  private func enclosingNavigationBar() -> UINavigationBar? {
    var view = superview
    while let current = view {
      if let bar = current as? UINavigationBar {
        return bar
      }
      view = current.superview
    }
    var responder: UIResponder? = self
    while let current = responder {
      if let controller = current as? UIViewController {
        return (controller as? UINavigationController)?.navigationBar
          ?? controller.navigationController?.navigationBar
      }
      responder = current.next
    }
    return nil
  }

  private func report() {
    guard let bar = tracker.superview as? UINavigationBar else {
      return
    }
    let slot = BarSlotMeasure.slot(of: bar, regionsView: tracker)
    guard slot != lastSlot else {
      return
    }
    lastSlot = slot
    accessibilityIdentifier = "bar-title-slot \(slot.sources)"
    onSlotChange(slot.payload)
  }
}

// Fills the navigation bar so its own layout callbacks fire whenever the bar resizes, its margins or
// safe area change, or a reserved region it read in updateConstraints changes.
// https://developer.apple.com/documentation/uikit/uiview/reservedregion
final class BarLayoutTracker: UIView {
  var onLayout: (() -> Void)?

  override class var requiresConstraintBasedLayout: Bool {
    return true
  }

  override init(frame: CGRect) {
    super.init(frame: frame)
    isUserInteractionEnabled = false
    backgroundColor = .clear
  }

  required init?(coder: NSCoder) {
    return nil
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    setNeedsUpdateConstraints()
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

  override func updateConstraints() {
    onLayout?()
    super.updateConstraints()
  }
}
