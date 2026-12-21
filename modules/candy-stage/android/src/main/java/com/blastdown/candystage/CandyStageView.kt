package com.blastdown.candystage

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.view.animation.AnimationUtils
import com.facebook.react.R
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin

/**
 * Plays candy scenes over the whole game screen.
 *
 * The real board and its cells are moved in the same step that prepares the
 * canvas, so blocks and effects never drift apart, and a scene starts on the
 * frame that shows its turn. Between scenes the view has no listener, draws
 * nothing and costs nothing.
 *
 * Places are in page units, where the board is 320 wide.
 */
class CandyStageView(context: Context, appContext: AppContext) :
  ExpoView(context, appContext), ViewTreeObserver.OnPreDrawListener {

  private val scenes = ArrayList<Scene>()
  private var lastId = ""
  private var session = 0
  private var cuts = -1
  private var clock = 0f
  private var lastFrame = 0L
  private var watched: ViewTreeObserver? = null

  /** Real views by their `nativeID`, without the `candy-` in front. */
  private val views = HashMap<String, View>()
  private val cells = arrayOfNulls<View>(CELLS)
  private val badges = arrayOfNulls<View>(CELLS)
  private val poses = Array(CELLS) { Pose() }
  private var ready = IntArray(0)
  /** The views have to be looked up again before the next frame. */
  private var stale = false

  private var left0 = 0f
  private var top0 = 0f
  private var unit = 1f
  private val anchorX = FloatArray(ANCHORS.size)
  private val anchorY = FloatArray(ANCHORS.size)
  private var boardX = 0f
  private var boardY = 0f
  private var boardZoom = 1f

  private val brush = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
  private val pen =
    Paint(Paint.ANTI_ALIAS_FLAG).apply {
      textAlign = Paint.Align.CENTER
      strokeJoin = Paint.Join.ROUND
    }
  private val box = RectF()
  private val rect = Rect()

  init {
    setWillNotDraw(false)
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
    Pictures.prepare(context)
  }

  // ---------- what the app asks for ----------

  internal fun play(encoded: EncodedScene) {
    if (encoded.id == lastId || encoded.numbers.size % Actor.STRIDE != 0) return
    lastId = encoded.id
    // The app shows a turn its older way until the pictures are loaded.
    if (!Pictures.ready || !isAttachedToWindow) return
    if (scenes.size >= MAX_SCENES) scenes.removeAt(0)
    scenes += Scene(encoded)
    stale = true
    watch()
    invalidate()
  }

  internal fun tremble(next: IntArray) {
    if (next.isEmpty() && ready.isEmpty()) return
    ready = next.filter { it in 0 until CELLS }.toIntArray()
    if (!isAttachedToWindow) return
    if (ready.isNotEmpty() && watched == null) stale = true
    watch()
    invalidate()
  }

  /** An undo: the scenes on screen belong to a board that is gone. The first
   *  value only sets the count (a reopened run may have undone before). */
  internal fun cut(next: Int) {
    if (next == cuts) return
    val first = cuts < 0
    cuts = next
    if (!first && scenes.isNotEmpty()) finish()
  }

  internal fun keepOnly(next: Int) {
    if (next == session) return
    session = next
    scenes.removeAll { it.session != next }
    if (scenes.isEmpty()) finish()
  }

  // ---------- life ----------

  private fun watch() {
    if (watched != null) return
    lastFrame = 0L
    watched = viewTreeObserver.also { it.addOnPreDrawListener(this) }
  }

  /** Puts every real view back and goes to sleep. */
  private fun finish() {
    scenes.clear()
    watched?.let { if (it.isAlive) it.removeOnPreDrawListener(this) }
    watched = null
    restoreViews()
    invalidate()
  }

  override fun onDetachedFromWindow() {
    finish()
    super.onDetachedFromWindow()
  }

  override fun onWindowVisibilityChanged(visibility: Int) {
    super.onWindowVisibilityChanged(visibility)
    if (visibility != VISIBLE) finish()
  }

  override fun onPreDraw(): Boolean {
    val now = AnimationUtils.currentAnimationTimeMillis()
    // A slow frame slows the show down instead of skipping part of it.
    if (lastFrame != 0L) clock += min(now - lastFrame, MAX_STEP_MS).toFloat()
    lastFrame = now

    if (stale) {
      stale = false
      findViews()
      scenes.forEach { if (it.begin < 0) it.begin = clock }
    }
    scenes.removeAll { clock - it.begin >= it.life }
    if (scenes.isEmpty() && ready.isEmpty()) {
      finish()
      return true
    }
    moveBoard()
    moveCells()
    invalidate()
    postInvalidateOnAnimation()
    return true
  }

  // ---------- the real views ----------

  private fun findViews() {
    restoreViews()
    views.clear()
    collect(rootView)
    for (index in 0 until CELLS) {
      val place = "${index / SIDE}-${index % SIDE}"
      cells[index] = views["cell-$place"]
      badges[index] = views["badge-$place"]
    }
    val board = views["board"] ?: return
    val root = rootView as? ViewGroup ?: return
    place(root, this)
    val myLeft = rect.left
    val myTop = rect.top
    place(root, board)
    left0 = (rect.left - myLeft).toFloat()
    top0 = (rect.top - myTop).toFloat()
    unit = board.width / BOARD
    for (index in ANCHORS.indices) {
      val view = views[ANCHORS[index]] ?: continue
      place(root, view)
      anchorX[index] = (rect.exactCenterX() - myLeft - left0) / unit
      anchorY[index] = (rect.exactCenterY() - myTop - top0) / unit
    }
  }

  /** Sets `rect` to where a view rests on the screen, without its own motion. */
  private fun place(root: ViewGroup, view: View) {
    rect.set(0, 0, view.width, view.height)
    root.offsetDescendantRectToMyCoords(view, rect)
  }

  private fun collect(view: View) {
    val id = view.getTag(R.id.view_tag_native_id) as? String
    if (id != null && id.startsWith(PREFIX)) views[id.substring(PREFIX.length)] = view
    if (view is ViewGroup) {
      for (index in 0 until view.childCount) collect(view.getChildAt(index))
    }
  }

  private fun restoreViews() {
    boardX = 0f
    boardY = 0f
    boardZoom = 1f
    views["frame"]?.let(::moveFrame)
    for (index in 0 until CELLS) {
      poses[index].reset()
      cells[index]?.let { poses[index].applyTo(it, unit) }
      badges[index]?.let { poses[index].applyTo(it, unit) }
    }
    for (star in 0 until STARS) views["star$star"]?.alpha = 1f
  }

  private fun moveFrame(frame: View) {
    frame.translationX = boardX * unit
    frame.translationY = boardY * unit
    frame.scaleX = boardZoom
    frame.scaleY = boardZoom
  }

  private fun moveBoard() {
    boardX = 0f
    boardY = 0f
    boardZoom = 1f
    for (scene in scenes) {
      for (kick in scene.kicks) {
        val t = clock - scene.begin - kick.start
        if (t < 0 || t >= kick.life) continue
        val p = t / kick.life
        if (kick.down) {
          boardY += sin(PI.toFloat() * p) * kick.amount
        } else {
          val fade = (1 - p).pow(2)
          boardX += sin(t / 15) * kick.amount * fade
          boardY += cos(t / 19) * kick.amount * 0.7f * fade
          boardZoom += kick.zoom * sin(PI.toFloat() * p.pow(0.6f))
        }
      }
    }
    views["frame"]?.let(::moveFrame)
  }

  private fun moveCells() {
    poses.forEach(Pose::reset)
    for (scene in scenes) {
      for (nudge in scene.nudges) {
        val t = clock - scene.begin - nudge.start
        if (t < nudge.kind.life) poses[nudge.cell].add(nudge, t)
      }
    }
    for (cell in ready) poses[cell].tremble(cell / SIDE, cell % SIDE, clock)
    for (index in 0 until CELLS) {
      cells[index]?.let { poses[index].applyTo(it, unit) }
      badges[index]?.let { poses[index].applyTo(it, unit) }
    }
    for (star in 0 until STARS) {
      val hidden = scenes.any { it.veilStar == star && clock - it.begin < it.veilUntil }
      views["star$star"]?.alpha = if (hidden) 0f else 1f
    }
  }

  // ---------- drawing ----------

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    if (scenes.isEmpty() || views["board"] == null) return
    canvas.save()
    canvas.translate(left0, top0)
    canvas.scale(unit, unit)

    canvas.save()
    canvas.translate(MIDDLE + boardX, MIDDLE + boardY)
    canvas.scale(boardZoom, boardZoom)
    canvas.translate(-MIDDLE, -MIDDLE)
    for (scene in scenes) drawActors(canvas, scene, 0)
    for (scene in scenes) drawActors(canvas, scene, 1)
    canvas.restore()

    for (scene in scenes) drawBadges(canvas, scene)
    for (scene in scenes) drawActors(canvas, scene, 2)
    for (scene in scenes) drawActors(canvas, scene, 3)
    for (scene in scenes) drawLabels(canvas, scene)
    drawWords(canvas)
    canvas.restore()
  }

  private fun drawActors(canvas: Canvas, scene: Scene, layer: Int) {
    val now = clock - scene.begin
    for (actor in scene.actors) {
      val t = now - actor.start
      if (actor.layer != layer || t < 0 || t >= actor.life) continue
      val p = t / actor.life
      val alpha = scene.track(actor.alpha, p)
      val bitmap = Pictures.of(actor.sprite)
      if (alpha <= 0.004f || bitmap == null) continue

      var x = actor.x
      var y = actor.y
      if (actor.anchor >= 0) {
        x += anchorX[actor.anchor]
        y += anchorY[actor.anchor]
      }
      var turn = actor.turn + scene.track(actor.turning, p, 0f)
      if (actor.thrown) {
        val s = t / 1000
        val slow = (1 - exp(-2.2f * s)) / 2.2f
        x += actor.vx * slow
        y += actor.vy * slow + actor.gravity * s * s / 2
        turn += actor.spin * slow * 1.6f
      } else {
        turn += actor.spin * p
      }
      if (actor.dx != 0f || actor.dy != 0f) {
        val go = easeOut(p)
        x += actor.dx * go
        y += actor.dy * go
      }
      if (actor.toAnchor >= 0) {
        val q = scene.track(actor.path, p, p)
        x = bent(x, anchorX[actor.toAnchor], actor.bendX, q)
        y = bent(y, anchorY[actor.toAnchor], actor.bendY, q)
      }
      if (actor.shake != 0f) {
        val most = actor.shake * p * p
        x += sin(t / 8 + actor.x / CELL) * most
        y += cos(t / 9 + actor.y / CELL) * most * 0.76f
      }
      val size = scene.track(actor.size, p)
      val w = actor.w * size
      val h = actor.h * if (actor.tall < 0) size else scene.track(actor.tall, p)
      brush.colorFilter = Pictures.tint(actor.tint)
      box.set(x - w / 2, y - h / 2, x + w / 2, y + h / 2)
      if (layer == 0) {
        drawBehindBlocks(canvas, scene, bitmap, alpha)
      } else {
        drawPicture(canvas, bitmap, turn, alpha)
      }
    }
    brush.colorFilter = null
  }

  /** The way from one place to another, pushed aside in the middle. */
  private fun bent(from: Float, to: Float, bend: Float, q: Float): Float {
    val side = (from + to) / 2 + bend
    return (1 - q) * (1 - q) * from + 2 * (1 - q) * q * side + q * q * to
  }

  /** Draws a picture into `box`. */
  private fun drawPicture(canvas: Canvas, bitmap: Bitmap, turn: Float, alpha: Float) {
    brush.alpha = (min(1f, alpha) * 255).toInt()
    if (turn == 0f) {
      canvas.drawBitmap(bitmap, null, box, brush)
      return
    }
    canvas.save()
    canvas.rotate(Math.toDegrees(turn.toDouble()).toFloat(), box.centerX(), box.centerY())
    canvas.drawBitmap(bitmap, null, box, brush)
    canvas.restore()
  }

  /** The stage lies over the board, so a picture that belongs under the blocks
   *  is drawn only where no block stands. */
  private fun drawBehindBlocks(canvas: Canvas, scene: Scene, bitmap: Bitmap, alpha: Float) {
    for (cell in 0 until CELLS) {
      if (scene.solid[cell]) continue
      val left = INSET - GUTTER / 2 + (cell % SIDE) * PITCH
      val top = INSET - GUTTER / 2 + (cell / SIDE) * PITCH
      if (!box.intersects(left, top, left + PITCH, top + PITCH)) continue
      canvas.save()
      canvas.clipRect(left, top, left + PITCH, top + PITCH)
      drawPicture(canvas, bitmap, 0f, alpha)
      canvas.restore()
    }
  }

  private fun drawBadges(canvas: Canvas, scene: Scene) {
    for (badge in scene.badges) {
      val t = clock - scene.begin - badge.start
      if (t < 0 || t >= badge.life) continue
      val p = t / badge.life
      val grow = 1 + (badge.grow - 1) * if (badge.late) p * p else easeOut(p)
      val x = badge.x + sin(t / 7) * badge.shake * if (badge.late) p * p else p
      val round = (if (badge.hot) 13.5f else 12f) * grow
      pen.style = Paint.Style.FILL
      pen.color = if (badge.hot) HOT else DARK
      canvas.drawCircle(x, badge.y, round, pen)
      pen.style = Paint.Style.STROKE
      pen.strokeWidth = 2 * grow
      pen.color = if (badge.hot) Color.WHITE else CREAM
      canvas.drawCircle(x, badge.y, round, pen)
      pen.style = Paint.Style.FILL
      pen.typeface = Pictures.numberFont
      pen.textSize = (if (badge.hot) 16 else 14) * grow
      canvas.drawText(badge.text, x, badge.y - (pen.ascent() + pen.descent()) / 2, pen)
    }
  }

  private fun drawLabels(canvas: Canvas, scene: Scene) {
    for (label in scene.labels) {
      val t = clock - scene.begin - label.start
      if (t < 0 || t >= Scene.LABEL_MS) continue
      val p = t / Scene.LABEL_MS
      val alpha = (along(LABEL_FADE, p) * 255).toInt()
      pen.typeface = Pictures.wordFont
      pen.textSize = label.size * along(LABEL_GROW, p)
      val y = label.y - 34 * easeOut(p) - (pen.ascent() + pen.descent()) / 2
      pen.style = Paint.Style.STROKE
      pen.strokeWidth = pen.textSize * 0.26f
      pen.color = OUTLINE
      pen.alpha = alpha
      canvas.drawText(label.text, label.x, y, pen)
      pen.style = Paint.Style.FILL
      pen.color = label.color
      pen.alpha = alpha
      canvas.drawText(label.text, label.x, y, pen)
    }
  }

  private fun drawWords(canvas: Canvas) {
    // One word at a time: a newer one sends the older away.
    var newest = -1f
    for (scene in scenes) {
      for (word in scene.words) {
        val start = scene.begin + word.start
        if (start <= clock) newest = max(newest, start)
      }
    }
    for (scene in scenes) {
      for (word in scene.words) {
        val start = scene.begin + word.start
        var until = start + word.hold
        if (start < newest) until = min(until, newest + WORD_GIVES_WAY_MS)
        if (start <= clock && clock < until) drawWord(canvas, word, clock - start, until - clock)
      }
    }
  }

  private fun drawWord(canvas: Canvas, word: Word, t: Float, left: Float) {
    val layout = word.layout ?: WordLayout(word, MIDDLE).also { word.layout = it }
    val out = min(1f, left / 170)
    Pictures.of(Pictures.GLOW)?.let {
      brush.colorFilter = Pictures.tint(WORD_SHADE)
      val half = layout.total * 1.25f
      box.set(MIDDLE - 215, word.y - half, MIDDLE + 215, word.y + half)
      drawPicture(canvas, it, 0f, 0.62f * min(1f, t / 90) * out)
      brush.colorFilter = null
    }
    for (front in SIDES) {
      for (placed in layout.letters) {
        val s = t - placed.at
        if (s < 0) continue
        val art = Letters.of(placed.glyph, placed.paint)
        val grow = along(LETTER_BOUNCE, s) + (1 - out) * 0.22f
        val bob = sin((t - placed.at * 3) / 150) * 1.6f
        val x = placed.x + (placed.x - MIDDLE) * (1 - out) * 0.25f
        val y = placed.y + bob - (1 - out) * 14
        val w = art.w * placed.share * grow / 2
        val h = art.h * placed.share * grow / 2
        box.set(x - w, y - h, x + w, y + h)
        // An outline is stored as a shape only, and takes the brush's colour.
        brush.color = OUTLINE
        drawPicture(canvas, if (front) art.face else art.back, 0f, min(1f, s / 45) * out)
      }
    }
    brush.color = Color.BLACK
  }

  private companion object {
    const val PREFIX = "candy-"
    const val SIDE = 8
    const val CELLS = SIDE * SIDE
    const val STARS = 3
    const val MAX_SCENES = 4
    const val MAX_STEP_MS = 50L
    const val WORD_GIVES_WAY_MS = 90f

    const val BOARD = 320f
    const val MIDDLE = BOARD / 2
    const val INSET = 4f
    const val GUTTER = 2f
    const val CELL = (BOARD - 2 * INSET - 7 * GUTTER) / 8
    const val PITCH = CELL + GUTTER

    /** In the order of `ANCHORS` in `encode.ts`. */
    val ANCHORS = arrayOf("score", "star0", "star1", "star2")
    val SIDES = booleanArrayOf(false, true)
    val HOT = Color.parseColor("#d8281e")
    // Badge fill and ring: the same as `badgeFill` and `timerNormal` in
    // src/ui/themes.ts, so a badge keeps its colour when the stage takes over.
    val DARK = Color.parseColor("#1a1014")
    val CREAM = Color.parseColor("#ffffff")
    const val WORD_SHADE = 0x1c0713
    val LABEL_FADE = floatArrayOf(0f, 0f, 0.08f, 1f, 0.7f, 1f, 1f, 0f)
    val LABEL_GROW = floatArrayOf(0f, 0.4f, 0.14f, 1.18f, 0.24f, 1f)
    val LETTER_BOUNCE = floatArrayOf(0f, 1.95f, 85f, 0.86f, 150f, 1.1f, 215f, 1f)
  }
}
