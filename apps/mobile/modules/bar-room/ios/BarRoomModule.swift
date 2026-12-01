import ExpoModulesCore

public final class BarRoomModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BarRoom")

    View(BarRoomProbeView.self) {
      Events("onRoom")
    }
  }
}
