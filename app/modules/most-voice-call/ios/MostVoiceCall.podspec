Pod::Spec.new do |s|
  s.name = 'MostVoiceCall'
  s.version = '1.0.0'
  s.summary = 'Speaker choice for MostBox voice calls'
  s.homepage = 'https://most.box'
  s.license = 'MIT'
  s.author = 'MostBox'
  s.source = { git: '' }
  s.platforms = { ios: '16.4' }
  s.swift_version = '5.9'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
end
