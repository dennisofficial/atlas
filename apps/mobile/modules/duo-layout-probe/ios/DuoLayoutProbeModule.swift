import ExpoModulesCore

public final class DuoLayoutProbeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("DuoLayoutProbe")

    View(DuoLayoutProbeView.self) {
      Events("onLayoutReport")
    }
  }
}
