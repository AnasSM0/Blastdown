package com.blastdown.candystage

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Shader
import android.util.LruCache
import kotlin.math.ceil
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt

internal val OUTLINE = Color.parseColor("#2c0f20")

/** One letter as two pictures. All outlines go down before any face, so no
 *  letter cuts into its neighbour. */
internal class Letter(val back: Bitmap, val face: Bitmap, val w: Float, val h: Float)

/** Letters of the big words, painted once each and then only moved. */
internal object Letters {
  /** Every letter is painted at this size and shown smaller. */
  const val TALL = 96f
  private const val SHARP = 2f
  private const val PAD = TALL * 0.3f
  private const val BASE = PAD + TALL * 0.92f
  private const val CACHE_BYTES = 24 * 1024 * 1024

  private val colors =
    mapOf(
      "gold" to listOf("#fff3b0", "#ffc531", "#ff8f1f"),
      "pink" to listOf("#ffe0f0", "#ff82bd", "#f0438f"),
      "blue" to listOf("#dff4ff", "#54bbff", "#1e84f0"),
      "purple" to listOf("#f0e2ff", "#b57bff", "#7d3df0"),
      "green" to listOf("#e2ffe9", "#5fe08d", "#1fae57"),
      "stone" to listOf("#fff1df", "#e0b9a0", "#9d6b5c"),
    )

  private val cache =
    object : LruCache<String, Letter>(CACHE_BYTES) {
      override fun sizeOf(key: String, value: Letter) =
        value.back.allocationByteCount + value.face.allocationByteCount
    }

  private fun ink() =
    Paint(Paint.ANTI_ALIAS_FLAG).apply {
      typeface = Pictures.wordFont
      textSize = TALL
      strokeJoin = Paint.Join.ROUND
    }

  fun wide(glyph: String): Float = ink().measureText(glyph)

  fun of(glyph: String, paint: String): Letter {
    val key = glyph + paint
    return cache.get(key) ?: paintLetter(glyph, paint).also { cache.put(key, it) }
  }

  /** The letters most turns need, painted before the first clear. */
  fun warmUp() {
    val usual = listOf("NICEGRATSUPDOBLH!" to "gold", "COMBOx2345" to "blue", "BOM!" to "stone")
    for ((text, paint) in usual) {
      text.toSet().forEach { of(it.toString(), paint) }
    }
  }

  private fun paintLetter(glyph: String, name: String): Letter {
    val ink = ink()
    val w = ceil((ink.measureText(glyph) + PAD * 2) * SHARP).toInt()
    val h = ceil((TALL * 1.15f + PAD * 2) * SHARP).toInt()

    val back = Bitmap.createBitmap(w, h, Bitmap.Config.ALPHA_8)
    Canvas(back).apply {
      scale(SHARP, SHARP)
      ink.style = Paint.Style.STROKE
      ink.strokeWidth = TALL * 0.3f
      drawText(glyph, PAD, BASE + TALL * 0.07f, ink)
      drawText(glyph, PAD, BASE, ink)
    }

    val face = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    Canvas(face).apply {
      scale(SHARP, SHARP)
      ink.strokeWidth = TALL * 0.11f
      ink.color = Color.parseColor("#fffaf0")
      drawText(glyph, PAD, BASE, ink)
      val shades = (colors[name] ?: colors.getValue("gold")).map(Color::parseColor).toIntArray()
      val stops = floatArrayOf(0f, 0.42f, 1f)
      ink.style = Paint.Style.FILL
      ink.shader =
        LinearGradient(0f, BASE - TALL * 0.74f, 0f, BASE, shades, stops, Shader.TileMode.CLAMP)
      drawText(glyph, PAD, BASE, ink)
    }
    return Letter(back, face, w / SHARP, h / SHARP)
  }
}

internal class Placed(
  val glyph: String,
  val paint: String,
  val share: Float,
  val x: Float,
  val y: Float,
  /** Letters land one after another, closer together towards the end. */
  val at: Float,
)

/** Lines of letters around the middle of the board, shrunk to fit its width. */
internal class WordLayout(word: Word, middle: Float) {
  val letters = ArrayList<Placed>()
  val total: Float

  init {
    val rows =
      word.lines.map { line ->
        val width = line.text.map { Letters.wide(it.toString()) }.sum() * GAP
        line to min(line.size, WIDEST / width * Letters.TALL).roundToInt().toFloat()
      }
    total = rows.map { (_, height) -> height * LINE }.sum()
    var top = word.y - total / 2
    for ((line, height) in rows) {
      val share = height / Letters.TALL
      val wides = line.text.map { Letters.wide(it.toString()) * share }
      var x = middle - wides.sum() * GAP / 2
      top += height * LINE
      line.text.forEachIndexed { index, glyph ->
        if (glyph != ' ') {
          val at = 24f * letters.size.toFloat().pow(0.82f)
          val y = top - height * 0.49f
          letters += Placed(glyph.toString(), line.paint, share, x + wides[index] / 2, y, at)
        }
        x += wides[index] * GAP
      }
    }
  }

  private companion object {
    const val GAP = 1.02f
    const val LINE = 0.98f
    const val WIDEST = 314f
  }
}
