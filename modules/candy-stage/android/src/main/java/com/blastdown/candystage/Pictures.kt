package com.blastdown.candystage

import android.content.Context
import android.content.res.AssetManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.PorterDuff
import android.graphics.PorterDuffColorFilter
import android.graphics.Typeface

/** The effect pictures, in the order of `CANDY_SPRITES` in `sprites.ts`. Read
 *  once for the whole app, away from the main thread. */
internal object Pictures {
  private val blocks = listOf("cyan", "purple", "amber", "green", "pink", "rubble")
  private val others =
    listOf("flash", "crack", "glow", "ring", "spark", "puff", "streak", "star", "dot", "well")
  private val names =
    blocks + blocks.flatMap { block -> List(6) { piece -> "$block-$piece" } } + others
  val GLOW = names.indexOf("glow")

  private val bitmaps = arrayOfNulls<Bitmap>(names.size)
  private val tints = HashMap<Int, PorterDuffColorFilter>()
  private var started = false

  lateinit var wordFont: Typeface
    private set

  lateinit var numberFont: Typeface
    private set

  const val LOADING = 0
  const val READY = 1
  const val FAILED = -1

  /** The last thing the loader sets, so the stage never sees half of it. */
  @Volatile
  var state = LOADING
    private set

  val ready: Boolean
    get() = state == READY

  /** Starts loading once. The app asks for [state] and shows a turn its older
   *  way until this is ready, or for good if a picture could not be loaded: a
   *  weak phone that runs out of memory here must lose the effects, not the
   *  game. */
  @Synchronized
  fun prepare(context: Context) {
    if (started) return
    started = true
    val assets = context.applicationContext.assets
    Thread { state = runCatching { load(assets) }.map { READY }.getOrDefault(FAILED) }.start()
  }

  private fun load(assets: AssetManager) {
    names.forEachIndexed { index, name ->
      bitmaps[index] = assets.open("candy/$name.png").use(BitmapFactory::decodeStream)
      bitmaps[index]?.prepareToDraw()
    }
    wordFont = Typeface.createFromAsset(assets, "candy/LilitaOne-Regular.ttf")
    // Fuse numbers use the face the app's own badges use, so a number does not
    // change face when the stage takes a badge over.
    numberFont = wordFont
    Letters.warmUp()
  }

  fun of(index: Int): Bitmap? = bitmaps.getOrNull(index)

  fun tint(color: Int): PorterDuffColorFilter? =
    if (color < 0) {
      null
    } else {
      tints.getOrPut(color) {
        PorterDuffColorFilter(color or (0xFF shl 24), PorterDuff.Mode.SRC_IN)
      }
    }
}
