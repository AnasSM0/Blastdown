package com.blastdown.candystage

import android.os.SystemClock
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

    View(CandyStageView::class) {
      Prop("session") { view: CandyStageView, session: Int -> view.keepOnly(session) }
      Prop("cut") { view: CandyStageView, cut: Int -> view.cut(cut) }
      Prop("ready") { view: CandyStageView, cells: IntArray -> view.tremble(cells) }
      Prop("scene") { view: CandyStageView, scene: EncodedScene? -> scene?.let(view::play) }
    }
  }
}
