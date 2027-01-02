import ExpoModulesCore
import PDFKit

private let maxPagePixels = 12_000_000.0

// Same interface as on Android, so one list shows the pages on both.
public class MostPdfPreviewModule: Module {
  private let queue = DispatchQueue(label: "most.pdf-preview")

  private var pagesDirectory: URL {
    FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("most-pdf-preview", isDirectory: true)
  }

  public func definition() -> ModuleDefinition {
    Name("MostPdfPreview")

    // Page sizes in points. Drops the pages drawn for the document before.
    AsyncFunction("open") { (uri: String) -> [[String: Double]] in
      try? FileManager.default.removeItem(at: self.pagesDirectory)
      let document = try self.document(uri)
      return (0..<document.pageCount).compactMap { index in
        guard let page = document.page(at: index) else { return nil }
        let size = self.size(of: page)
        return ["width": size.width, "height": size.height]
      }
    }.runOnQueue(queue)

    AsyncFunction("renderPage") { (uri: String, index: Int, width: Int) -> String in
      let target = self.pagesDirectory
        .appendingPathComponent("\(index)-\(width).jpg")
      if FileManager.default.fileExists(atPath: target.path) {
        return target.absoluteString
      }
      guard let page = try self.document(uri).page(at: index) else {
        throw Exception(name: "PdfPageMissing", description: "PDF page is missing")
      }
      let size = self.size(of: page)
      let wanted = Double(max(width, 1)) / size.width
      let scale = min(wanted, (maxPagePixels / (size.width * size.height)).squareRoot())
      let pixels = CGSize(width: size.width * scale, height: size.height * scale)
      let format = UIGraphicsImageRendererFormat()
      format.scale = 1
      format.opaque = true
      // The thumbnail already follows the page's rotation.
      let data = UIGraphicsImageRenderer(size: pixels, format: format)
        .jpegData(withCompressionQuality: 0.9) { context in
          UIColor.white.setFill()
          context.fill(CGRect(origin: .zero, size: pixels))
          page.thumbnail(of: pixels, for: .cropBox)
            .draw(in: CGRect(origin: .zero, size: pixels))
        }
      try FileManager.default.createDirectory(
        at: self.pagesDirectory, withIntermediateDirectories: true)
      try data.write(to: target)
      return target.absoluteString
    }.runOnQueue(queue)

    AsyncFunction("close") {
      try? FileManager.default.removeItem(at: self.pagesDirectory)
    }.runOnQueue(queue)
  }

  private func document(_ uri: String) throws -> PDFDocument {
    guard let url = URL(string: uri), url.isFileURL,
      let document = PDFDocument(url: url), !document.isLocked
    else {
      throw Exception(name: "PdfUnreadable", description: "This PDF cannot be opened")
    }
    return document
  }

  private func size(of page: PDFPage) -> CGSize {
    let bounds = page.bounds(for: .cropBox)
    let width = max(bounds.width, 1)
    let height = max(bounds.height, 1)
    return page.rotation % 180 == 0
      ? CGSize(width: width, height: height)
      : CGSize(width: height, height: width)
  }
}
