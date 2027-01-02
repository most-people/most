Pod::Spec.new do |s|
  s.name = 'MostPdfPreview'
  s.version = '1.0.0'
  s.summary = 'PDF pages for the MostBox file preview'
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
