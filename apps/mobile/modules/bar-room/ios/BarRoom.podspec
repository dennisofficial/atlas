Pod::Spec.new do |s|
  s.name           = 'BarRoom'
  s.version        = '1.0.0'
  s.summary        = 'Reports the width and horizontal margins of the UINavigationBar that holds a view'
  s.description    = 'Reports the width and horizontal margins of the UINavigationBar that holds a view'
  s.license        = 'MIT'
  s.author         = 'Atlas'
  s.homepage       = 'https://github.com/dennisofficial/atlas'
  s.platforms      = {
    :ios => '26.0'
  }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
