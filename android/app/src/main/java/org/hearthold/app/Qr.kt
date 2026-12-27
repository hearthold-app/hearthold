package org.hearthold.app

import androidx.camera.core.ImageProxy
import com.google.zxing.BinaryBitmap
import com.google.zxing.LuminanceSource
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.ReaderException
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader

object Qr {
    fun read(image: ImageProxy): String? {
        val plane = image.planes[0]
        val from = plane.buffer.apply { rewind() }
        val bytes = ByteArray(plane.rowStride * image.height)
        from.get(bytes, 0, minOf(from.remaining(), bytes.size))
        return read(PlanarYUVLuminanceSource(bytes, plane.rowStride, image.height, 0, 0, image.width, image.height, false))
    }

    /** A terminal may show the code light on dark: both are tried. */
    fun read(source: LuminanceSource): String? = listOf(source, source.invert()).firstNotNullOfOrNull {
        try { QRCodeReader().decode(BinaryBitmap(HybridBinarizer(it))).text } catch (_: ReaderException) { null }
    }
}
