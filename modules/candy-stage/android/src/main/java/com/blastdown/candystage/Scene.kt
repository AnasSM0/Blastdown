package com.blastdown.candystage

import android.graphics.Color
import kotlin.math.max
import kotlin.math.pow
import org.json.JSONArray
import org.json.JSONObject

internal fun easeOut(p: Float) = 1f - (1f - p.coerceIn(0f, 1f)).pow(3)

/** A value on a line through `points`: time, value, time, value. */
internal fun along(
  points: FloatArray,
  time: Float,
  from: Int = 0,
  count: Int = points.size / 2,
): Float {
  var at = from
  if (time <= points[at]) return points[at + 1]
  for (index in 1 until count) {
    val next = from + index * 2
    if (time <= points[next]) {
      val span = points[next] - points[at]
      val part = if (span <= 0f) 1f else (time - points[at]) / span
      return points[at + 1] + (points[next + 1] - points[at + 1]) * part
    }
    at = next
  }
  return points[at + 1]
}

/** One moving picture. The order of the fields is that of `encode.ts`. */
internal class Actor(numbers: DoubleArray, at: Int) {
  val sprite = numbers[at].toInt()
  val tint = numbers[at + 1].toInt()
  val layer = numbers[at + 2].toInt()
  val start = numbers[at + 3].toFloat()
  val life = numbers[at + 4].toFloat()
  val x = numbers[at + 5].toFloat()
  val y = numbers[at + 6].toFloat()
  val w = numbers[at + 7].toFloat()
  val h = numbers[at + 8].toFloat()
  val turn = numbers[at + 9].toFloat()
  val spin = numbers[at + 10].toFloat()
  val vx = numbers[at + 11].toFloat()
  val vy = numbers[at + 12].toFloat()
  val gravity = numbers[at + 13].toFloat()
  val dx = numbers[at + 14].toFloat()
  val dy = numbers[at + 15].toFloat()
  val shake = numbers[at + 16].toFloat()
  val size = numbers[at + 17].toInt()
  val tall = numbers[at + 18].toInt()
  val alpha = numbers[at + 19].toInt()
  val turning = numbers[at + 20].toInt()
  val anchor = numbers[at + 21].toInt()
  val toAnchor = numbers[at + 22].toInt()
  val path = numbers[at + 23].toInt()
  val bendX = numbers[at + 24].toFloat()
  val bendY = numbers[at + 25].toFloat()
  val thrown = vx != 0f || vy != 0f || gravity != 0f

  companion object {
    const val STRIDE = 26
  }
}

internal enum class Push(val life: Float) {
  LAND(190f),
  HOP(520f),
  DROP(230f),
}

internal class Nudge(
  val cell: Int,
  val start: Float,
  val kind: Push,
  val dx: Float,
  val dy: Float,
  val power: Float,
)

internal class Kick(
  val start: Float,
  val life: Float,
  val amount: Float,
  val zoom: Float,
  val down: Boolean,
)

internal class Label(
  val text: String,
  val x: Float,
  val y: Float,
  val size: Float,
  val color: Int,
  val start: Float,
)

internal class Badge(
  val text: String,
  val x: Float,
  val y: Float,
  val start: Float,
  val life: Float,
  val hot: Boolean,
  val grow: Float,
  val late: Boolean,
  val shake: Float,
)

internal class WordLine(val text: String, val size: Float, val paint: String)

internal class Word(val lines: List<WordLine>, val y: Float, val start: Float, val hold: Float) {
  /** Where each letter stands. Worked out when the word is first drawn. */
  var layout: WordLayout? = null
}

private fun <T> JSONArray?.list(read: (JSONObject) -> T): List<T> =
  if (this == null) emptyList() else List(length()) { read(getJSONObject(it)) }

private fun JSONObject.float(name: String) = optDouble(name, 0.0).toFloat()

/** One turn, ready to draw. `begin` is the stage's clock on its first frame. */
internal class Scene(encoded: EncodedScene) {
  val session = encoded.session
  var begin = -1f

  val actors =
    List(encoded.numbers.size / Actor.STRIDE) { Actor(encoded.numbers, it * Actor.STRIDE) }
  private val tracks = FloatArray(encoded.tracks.size) { encoded.tracks[it].toFloat() }

  val nudges: List<Nudge>
  val kicks: List<Kick>
  val labels: List<Label>
  val badges: List<Badge>
  val words: List<Word>

  /** Cells with a block on them: the lowest pictures stay behind these. */
  val solid = BooleanArray(64)
  val veilStar: Int
  val veilUntil: Float
  val life: Float

  init {
    val text = JSONObject(encoded.text)
    nudges =
      text.optJSONArray("nudges").list {
        val kind =
          when (it.getString("kind")) {
            "land" -> Push.LAND
            "drop" -> Push.DROP
            else -> Push.HOP
          }
        val cell = it.getInt("row") * 8 + it.getInt("column")
        Nudge(cell, it.float("start"), kind, it.float("dx"), it.float("dy"), it.float("power"))
      }
    kicks =
      text.optJSONArray("kicks").list {
        val down = it.optBoolean("down")
        Kick(it.float("start"), it.float("life"), it.float("amount"), it.float("zoom"), down)
      }
    labels =
      text.optJSONArray("labels").list {
        val color = Color.parseColor(it.getString("color"))
        val words = it.getString("text")
        Label(words, it.float("x"), it.float("y"), it.float("size"), color, it.float("start"))
      }
    badges =
      text.optJSONArray("badges").list {
        Badge(
          it.getString("text"),
          it.float("x"),
          it.float("y"),
          it.float("start"),
          it.float("life"),
          it.optBoolean("hot"),
          it.float("grow"),
          it.optBoolean("late"),
          it.float("shake"),
        )
      }
    words =
      text.optJSONArray("words").list { word ->
        val lines =
          word.optJSONArray("lines").list {
            WordLine(it.getString("text"), it.float("size"), it.getString("paint"))
          }
        Word(lines, word.float("y"), word.float("start"), word.float("hold"))
      }
    text.optJSONArray("solid")?.let { cells ->
      for (index in 0 until cells.length()) solid[cells.getInt(index)] = true
    }
    val veil = text.optJSONObject("starVeil")
    veilStar = veil?.optInt("index") ?: -1
    veilUntil = veil?.float("until") ?: 0f

    var end = veilUntil
    actors.forEach { end = max(end, it.start + it.life) }
    nudges.forEach { end = max(end, it.start + it.kind.life) }
    kicks.forEach { end = max(end, it.start + it.life) }
    labels.forEach { end = max(end, it.start + LABEL_MS) }
    badges.forEach { end = max(end, it.start + it.life) }
    words.forEach { end = max(end, it.start + it.hold) }
    life = end
  }

  /** The value of a shared curve, or `other` for a picture without one. */
  fun track(at: Int, time: Float, other: Float = 1f): Float =
    if (at < 0) other else along(tracks, time, at + 1, tracks[at].toInt())

  companion object {
    const val LABEL_MS = 760f
  }
}
