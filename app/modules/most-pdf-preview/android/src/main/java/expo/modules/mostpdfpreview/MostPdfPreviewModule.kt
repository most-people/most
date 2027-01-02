package expo.modules.mostpdfpreview

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.IOException
import kotlin.math.roundToInt
import kotlin.math.sqrt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private const val MAX_PAGE_PIXELS = 12_000_000.0

// Android has no built-in PDF viewer: pages are drawn with the system's
// PdfRenderer into image files, which the app lists.
class MostPdfPreviewModule : Module() {
  private val lock = Any()

  override fun definition() = ModuleDefinition {
    Name("MostPdfPreview")

    // Page sizes in points. Drops the pages drawn for the document before.
    AsyncFunction("open") Coroutine { uri: String ->
      withContext(Dispatchers.IO) {
        synchronized(lock) {
          pagesDirectory().deleteRecursively()
          withRenderer(uri) { renderer ->
            (0 until renderer.pageCount).map { index ->
              renderer.openPage(index).use { page ->
                mapOf("width" to page.width, "height" to page.height)
              }
            }
          }
        }
      }
    }

    AsyncFunction("renderPage") Coroutine { uri: String, index: Int, width: Int ->
      withContext(Dispatchers.IO) {
        synchronized(lock) { renderPage(uri, index, width) }
      }
    }

    AsyncFunction("close") Coroutine { ->
      withContext(Dispatchers.IO) {
        synchronized(lock) { pagesDirectory().deleteRecursively() }
      }
    }
  }

  private fun context(): Context =
    appContext.reactContext ?: throw IOException("Application context is unavailable")

  private fun pagesDirectory() = File(context().cacheDir, "most-pdf-preview")

  private fun <T> withRenderer(uri: String, action: (PdfRenderer) -> T): T {
    val source = Uri.parse(uri)
    val file = File(source.path ?: throw IOException("PDF has no path")).canonicalFile
    val roots = listOf(context().filesDir.canonicalFile, context().cacheDir.canonicalFile)
    if (source.scheme != "file" || roots.none { file.path.startsWith(it.path + File.separator) }) {
      throw IOException("PDF is outside application storage")
    }
    ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY).use { descriptor ->
      return PdfRenderer(descriptor).use(action)
    }
  }

  private fun renderPage(uri: String, index: Int, width: Int): String {
    val directory = pagesDirectory()
    val target = File(directory, "${uri.hashCode().toUInt()}-$index-$width.jpg")
    if (target.isFile) return Uri.fromFile(target).toString()
    return withRenderer(uri) { renderer ->
      renderer.openPage(index).use { page ->
        val pageWidth = page.width.coerceAtLeast(1)
        val pageHeight = page.height.coerceAtLeast(1)
        val wanted = width.coerceAtLeast(1).toDouble() / pageWidth
        val largest = sqrt(MAX_PAGE_PIXELS / (pageWidth.toDouble() * pageHeight))
        val scale = minOf(wanted, largest)
        val bitmap = Bitmap.createBitmap(
          (pageWidth * scale).roundToInt().coerceAtLeast(1),
          (pageHeight * scale).roundToInt().coerceAtLeast(1),
          Bitmap.Config.ARGB_8888
        )
        try {
          bitmap.eraseColor(Color.WHITE)
          page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
          directory.mkdirs()
          target.outputStream().use { bitmap.compress(Bitmap.CompressFormat.JPEG, 90, it) }
        } finally {
          bitmap.recycle()
        }
        Uri.fromFile(target).toString()
      }
    }
  }
}
