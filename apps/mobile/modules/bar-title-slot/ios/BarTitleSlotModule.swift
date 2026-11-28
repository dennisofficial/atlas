import ExpoModulesCore

public final class BarTitleSlotModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BarTitleSlot")

    View(BarTitleSlotView.self) {
      Events("onSlotChange")
    }
  }
}
