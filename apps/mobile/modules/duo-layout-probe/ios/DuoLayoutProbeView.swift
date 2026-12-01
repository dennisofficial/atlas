import ExpoModulesCore
import UIKit

public final class DuoLayoutProbeView: ExpoView {
  let onLayoutReport = EventDispatcher()
  private var lastReport: NSDictionary?
  private var settleWork: DispatchWorkItem?

  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
    backgroundColor = .clear
    observeTraits()
  }

  private func observeTraits() {
    guard #available(iOS 17.0, *) else {
      return
    }
    registerForTraitChanges(
      [
        UITraitHorizontalSizeClass.self,
        UITraitVerticalSizeClass.self,
        UITraitUserInterfaceStyle.self,
      ]
    ) { (view: DuoLayoutProbeView, _) in
      view.report()
    }
  }

  // updateConstraints runs only on a view that asks for constraint-based layout, and UIKit re-runs it
  // when a reserved region that it read there changes.
  // https://developer.apple.com/documentation/uikit/uiview/reservedregion
  public override class var requiresConstraintBasedLayout: Bool {
    return true
  }

  public override func didMoveToWindow() {
    super.didMoveToWindow()
    setNeedsUpdateConstraints()
    report()
  }

  public override func layoutSubviews() {
    super.layoutSubviews()
    report()
    reportAfterSettling()
  }

  public override func safeAreaInsetsDidChange() {
    super.safeAreaInsetsDidChange()
    report()
  }

  public override func layoutMarginsDidChange() {
    super.layoutMarginsDidChange()
    report()
  }

  public override func updateConstraints() {
    report()
    super.updateConstraints()
  }

  private func reportAfterSettling() {
    settleWork?.cancel()
    let work = DispatchWorkItem { [weak self] in
      self?.report()
    }
    settleWork = work
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.4, execute: work)
  }

  private func report() {
    guard window != nil else {
      return
    }
    let report = DuoLayoutMeasure.report(of: self)
    let snapshot = report as NSDictionary
    guard lastReport?.isEqual(snapshot) != true else {
      return
    }
    lastReport = snapshot
    onLayoutReport(report)
  }
}
