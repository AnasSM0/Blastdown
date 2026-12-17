package com.blastdown.candystage

import android.content.Context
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

  /** The last thing the loader sets, so the stage never sees half of it. */
  @Volatile
  var ready = false
    private set

  @Synchronized
  fun prepare(context: Context) {
    if (started) return
    started = true
    val assets = context.applicationContext.assets
    Thread {
      names.forEachIndexed { index, name ->
        bitmaps[index] = assets.open("candy/$name.png").use(BitmapFactory::decodeStream)
        bitmaps[index]?.prepareToDraw()
      }
      wordFont = Typeface.createFromAsset(assets, "candy/LilitaOne-Regular.ttf")
      numberFont =
        runCatching { Typeface.createFromAsset(assets, "fonts/JetBrainsMono_700Bold.ttf") }
          .getOrDefault(Typeface.DEFAULT_BOLD)
      Letters.warmUp()
      ready = true
    }.start()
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
