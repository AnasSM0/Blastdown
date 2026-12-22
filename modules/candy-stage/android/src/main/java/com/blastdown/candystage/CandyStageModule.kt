package com.blastdown.candystage

import android.os.SystemClock
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

/** One turn's effects as `src/ui/effects/candy/encode.ts` packs them. */
class EncodedScene : Record {
  @Field
  var id: String = ""

  @Field
  var session: Int = 0

  @Field
  var numbers: DoubleArray = DoubleArray(0)

  @Field
  var tracks: DoubleArray = DoubleArray(0)

  @Field
  var text: String = "{}"
}

class CandyStageModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("CandyStage")

    // Whether the pictures are loaded: `Pictures.LOADING`, `READY` or `FAILED`.
    // Asking starts the loading, so the app can ask before it shows the stage.
    Function("state") {
      val context = appContext.reactContext ?: return@Function Pictures.LOADING
      Pictures.prepare(context)
      Pictures.state
    }

    // Milliseconds since the phone was switched on, counting deep sleep. The
    // clock setting does not change it, so the Daily can tell a changed clock
    // from time that really passed.
    Function("uptimeMs") { SystemClock.elapsedRealtime().toDouble() }

    // How many times the phone has been switched on. The clock setting does
    // not change it and reading it needs no permission, so the Daily can tell a
    // restart from a changed clock. Null on any failure.
    Function("bootCount") {
      val context = appContext.reactContext ?: return@Function null
      try {
        Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT).toDouble()
      } catch (error: Exception) {
        null
      }
    }

    View(CandyStageView::class) {
      Prop("session") { view: CandyStageView, session: Int -> view.keepOnly(session) }
      Prop("cut") { view: CandyStageView, cut: Int -> view.cut(cut) }
      Prop("ready") { view: CandyStageView, cells: IntArray -> view.tremble(cells) }
      Prop("scene") { view: CandyStageView, scene: EncodedScene? -> scene?.let(view::play) }
    }
  }
}
