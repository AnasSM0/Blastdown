package com.blastdown.candystage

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

    View(CandyStageView::class) {
      Prop("session") { view: CandyStageView, session: Int -> view.keepOnly(session) }
      Prop("ready") { view: CandyStageView, cells: IntArray -> view.tremble(cells) }
      Prop("scene") { view: CandyStageView, scene: EncodedScene? -> scene?.let(view::play) }
    }
  }
}
