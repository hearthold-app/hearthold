package org.hearthold.app

import android.app.Service
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.Binder
import android.os.IBinder
import android.os.Parcel
import android.os.ParcelFileDescriptor
import kotlin.math.min
import kotlin.math.sqrt

private const val SIDE = 16_384

/** Pixels of a page: sharp when enlarged, without filling the memory with a strange one. */
internal fun pageSize(width: Int, height: Int): Pair<Int, Int> {
    val w = width.coerceAtLeast(1)
    val h = height.coerceAtLeast(1)
    val by = minOf(1600.0 / w, SIDE.toDouble() / h, sqrt(6e6 / (w.toDouble() * h)))
    return (w * by).toInt().coerceIn(1, SIDE) to (h * by).toInt().coerceIn(1, SIDE)
}

/**
 * Reads a PDF for [PaperActivity], in an isolated process: no file, no network, no permission, none of the rights of this phone on
 * the box. A paper may come from anyone, and the reader of the system is native code. It is given one descriptor, and gives images.
 */
class PdfService : Service() {
    private var pdf: PdfRenderer? = null

    private val door = object : Binder() {
        override fun onTransact(code: Int, data: Parcel, reply: Parcel?, flags: Int): Boolean = synchronized(this) {
            when (code) {
                OPEN -> {
                    val sizes = try { open(data.readFileDescriptor()) } catch (_: Exception) { null }   // damaged, or with a password
                    reply?.writeInt(pdf?.pageCount ?: 0)
                    reply?.writeIntArray(sizes ?: IntArray(0))
                    true
                }
                PAGE -> {
                    val n = data.readInt()
                    data.readFileDescriptor()?.let { out -> try { draw(n, out) } catch (_: Exception) { } }   // nothing written: no such page
                    true
                }
                else -> super.onTransact(code, data, reply, flags)
            }
        }
    }

    private fun open(from: ParcelFileDescriptor): IntArray {
        val r = PdfRenderer(from)
        pdf = r
        return IntArray(min(r.pageCount, MOST) * 2).also { all ->
            for (i in 0 until all.size / 2) {
                // One damaged page must not hide the others: the room of an A4 page, left empty.
                val (w, h) = try { r.openPage(i).use { pageSize(it.width, it.height) } } catch (_: Exception) { pageSize(595, 842) }
                all[2 * i] = w
                all[2 * i + 1] = h
            }
        }
    }

    private fun draw(n: Int, to: ParcelFileDescriptor) = ParcelFileDescriptor.AutoCloseOutputStream(to).use { out ->
        pdf!!.openPage(n).use { page ->
            val (w, h) = pageSize(page.width, page.height)
            val b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            b.eraseColor(Color.WHITE)
            page.render(b, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
            b.compress(Bitmap.CompressFormat.JPEG, 88, out)
            b.recycle()
        }
    }

    override fun onBind(intent: Intent): IBinder = door

    companion object {
        const val OPEN = IBinder.FIRST_CALL_TRANSACTION       // a descriptor → how many pages, then width and height of each
        const val PAGE = IBinder.FIRST_CALL_TRANSACTION + 1   // a number, a pipe → a JPEG in the pipe
        const val MOST = 500
    }
}
