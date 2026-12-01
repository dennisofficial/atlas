import UIKit

enum DuoLayoutMeasure {
  static func report(of probe: UIView) -> [String: Any] {
    var report: [String: Any] = [
      "api": api(of: probe),
      "screen": screen(),
      "probe": [
        "frame": GeometryPayload.rect(probe.convert(probe.bounds, to: nil)),
        "safeAreaInsets": GeometryPayload.insets(probe.safeAreaInsets),
      ],
    ]
    guard let window = probe.window else {
      return report
    }
    report["window"] = [
      "frame": GeometryPayload.rect(window.frame),
      "safeAreaInsets": GeometryPayload.insets(window.safeAreaInsets),
      "layoutMargins": GeometryPayload.insets(window.layoutMargins),
    ]
    report["regions"] = [
      "window": ReservedRegionReader.regions(of: window, toWindow: { $0 }),
      "probe": ReservedRegionReader.regions(of: probe, toWindow: { probe.convert($0, to: nil) }),
    ]
    if let scene = window.windowScene {
      report["scene"] = sceneReport(of: scene, probe: probe)
      report["statusBar"] = statusBar(of: scene)
    }
    if let tabBar = TabBarReader.report(from: probe, window: window) {
      report["tabBar"] = tabBar
    }
    if let bar = NavigationBarReader.report(from: probe) {
      report["navigationBar"] = bar
    }
    return report
  }

  private static let buildKeys = [
    "DTSDKName", "DTSDKBuild", "DTXcode", "DTXcodeBuild", "DTPlatformVersion",
  ]

  private static func api(of probe: UIView) -> [String: Any] {
    var api: [String: Any] = [
      "reservedRegionsCompiled": ReservedRegionReader.compiledIn,
      "reservedRegionsAvailable": ReservedRegionReader.availableAtRuntime,
      "reservedRegionClassPresent": ReservedRegionReader.classPresent,
      "viewRespondsToReservedRegions": ReservedRegionReader.viewResponds(probe),
      "systemVersion": UIDevice.current.systemVersion,
      "model": machineIdentifier(),
    ]
    let info = Bundle.main.infoDictionary ?? [:]
    for key in buildKeys {
      if let value = info[key] as? String {
        api[key] = value
      }
    }
    if let simulated = ProcessInfo.processInfo.environment["SIMULATOR_MODEL_IDENTIFIER"] {
      api["simulatorModel"] = simulated
    }
    return api
  }

  private static func screen() -> [String: Any] {
    let screen = UIScreen.main
    return [
      "bounds": GeometryPayload.rect(screen.bounds),
      "nativeBounds": GeometryPayload.rect(screen.nativeBounds),
      "scale": Double(screen.scale),
    ]
  }

  private static func sceneReport(of scene: UIWindowScene, probe: UIView) -> [String: Any] {
    let traits = probe.traitCollection
    var report: [String: Any] = [
      "interfaceOrientation": GeometryPayload.orientation(scene.interfaceOrientation),
      "effectiveOrientation": GeometryPayload.orientation(
        scene.effectiveGeometry.interfaceOrientation
      ),
      "coordinateSpaceBounds": GeometryPayload.rect(scene.coordinateSpace.bounds),
      "verticalBarEdge": VerticalBarEdgeReader.edge(of: traits),
      "horizontalSizeClass": GeometryPayload.sizeClass(traits.horizontalSizeClass),
      "verticalSizeClass": GeometryPayload.sizeClass(traits.verticalSizeClass),
    ]
    if #available(iOS 26.0, *) {
      report["effectiveCoordinateSpaceBounds"] = GeometryPayload.rect(
        scene.effectiveGeometry.coordinateSpace.bounds
      )
    }
    return report
  }

  private static func statusBar(of scene: UIWindowScene) -> [String: Any]? {
    guard let manager = scene.statusBarManager else {
      return nil
    }
    return [
      "frame": GeometryPayload.rect(manager.statusBarFrame),
      "isHidden": manager.isStatusBarHidden,
    ]
  }

  private static func machineIdentifier() -> String {
    var info = utsname()
    uname(&info)
    return withUnsafePointer(to: &info.machine) { pointer in
      pointer.withMemoryRebound(to: CChar.self, capacity: Int(_SYS_NAMELEN)) {
        String(cString: $0)
      }
    }
  }
}
