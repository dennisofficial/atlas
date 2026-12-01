import ExpoModulesCore
import UIKit

public final class BarRoomProbeView: ExpoView {
  let onRoom = EventDispatcher()
  private let tracker = BarLayoutTracker()
  private var lastRoom: BarRoom?

  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
    backgroundColor = .clear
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
      return
    }
    if tracker.superview !== bar {
      lastRoom = nil
      tracker.frame = bar.bounds
      tracker.autoresizingMask = [.flexibleWidth, .flexibleHeight]
      bar.insertSubview(tracker, at: 0)
      tracker.setNeedsUpdateConstraints()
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
    let room = BarRoom(bar: bar, occlusion: tracker.occlusion)
    guard room != lastRoom else {
      return
    }
    lastRoom = room
    onRoom(room.payload)
  }
}
